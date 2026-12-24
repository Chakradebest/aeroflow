//! Everything AeroFlow remembers, in one SQLite file on this computer.

use std::{collections::BTreeMap, path::Path};

use chrono::{DateTime, Local, NaiveDate};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use crate::{
    departure::Departure,
    flight::Flight,
    preferences::Preferences,
    session::{Finished, Session},
    stats::{self, Stats},
};

/// Each entry moves the file one version on. Only ever add to the end.
const MIGRATIONS: &[&str] = &[
    "
    CREATE TABLE kept (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE log (
        id INTEGER PRIMARY KEY,
        -- The user's own calendar day on which it started, YYYY-MM-DD.
        day TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        ended_at INTEGER NOT NULL,
        focus_secs INTEGER NOT NULL CHECK (focus_secs >= 0),
        outcome TEXT NOT NULL,
        task TEXT NOT NULL,
        category TEXT NOT NULL,
        plan TEXT NOT NULL
    ) STRICT;
    CREATE INDEX log_by_day ON log (day);
    CREATE INDEX log_by_start ON log (started_at DESC);
",
    "
    -- Both empty for sessions without a route.
    ALTER TABLE log ADD COLUMN flight TEXT;
    ALTER TABLE log ADD COLUMN flown_km INTEGER;
",
    "
    -- One JSON object each: they are few, and always read together.
    CREATE TABLE departures (id INTEGER PRIMARY KEY, body TEXT NOT NULL) STRICT;
",
];

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("AeroFlow's data file couldn't be read or written: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("Something in AeroFlow's data file isn't readable: {0}")]
    Content(#[from] serde_json::Error),
    #[error("This data was made by a newer version of AeroFlow. Update the app to open it.")]
    TooNew,
}

type Result<T> = std::result::Result<T, StoreError>;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub id: i64,
    pub started_at: i64,
    pub ended_at: i64,
    pub focus_secs: i64,
    pub outcome: String,
    pub task: String,
    pub category: String,
    pub flight: Option<Flight>,
    pub flown_km: Option<i64>,
}

pub struct Store {
    db: Connection,
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        Self::prepare(Connection::open(path)?)
    }

    pub fn in_memory() -> Result<Self> {
        Self::prepare(Connection::open_in_memory()?)
    }

    fn prepare(mut db: Connection) -> Result<Self> {
        // The log keeps a crash from leaving half a change behind.
        db.pragma_update(None, "journal_mode", "WAL")?;
        db.pragma_update(None, "synchronous", "FULL")?;
        let version: usize =
            db.query_row("PRAGMA user_version", [], |row| row.get::<_, u32>(0))? as usize;
        if version > MIGRATIONS.len() {
            return Err(StoreError::TooNew);
        }
        for (index, migration) in MIGRATIONS.iter().enumerate().skip(version) {
            let change = db.transaction()?;
            change.execute_batch(migration)?;
            change.pragma_update(None, "user_version", index as u32 + 1)?;
            change.commit()?;
        }
        Ok(Self { db })
    }

    fn get(&self, key: &str) -> Result<Option<String>> {
        Ok(self
            .db
            .query_row("SELECT value FROM kept WHERE key = ?1", [key], |row| {
                row.get(0)
            })
            .optional()?)
    }

    fn set(db: &Connection, key: &str, value: &str) -> Result<()> {
        db.execute(
            "INSERT INTO kept VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2",
            [key, value],
        )?;
        Ok(())
    }

    pub fn preferences(&self) -> Result<Preferences> {
        let kept = self.get("preferences")?;
        Ok(
            match kept.and_then(|text| serde_json::from_str(&text).ok()) {
                Some(value) => Preferences::from_value(&value),
                None => Preferences::default(),
            },
        )
    }

    pub fn save_preferences(&self, preferences: &Preferences) -> Result<()> {
        Self::set(
            &self.db,
            "preferences",
            &serde_json::to_string(preferences)?,
        )
    }

    pub fn session(&self) -> Result<Option<Session>> {
        match self.get("session")? {
            Some(text) => Ok(Some(serde_json::from_str(&text)?)),
            None => Ok(None),
        }
    }

    pub fn save_session(&self, session: &Session) -> Result<()> {
        Self::set(&self.db, "session", &serde_json::to_string(session)?)
    }

    pub fn drop_session(&self) -> Result<()> {
        self.db
            .execute("DELETE FROM kept WHERE key = 'session'", [])?;
        Ok(())
    }

    /// Moves the session in progress to the log, both or neither.
    pub fn finish(&mut self, done: &Finished) -> Result<()> {
        let day = local_day(done.started_at);
        let change = self.db.transaction()?;
        change.execute(
            "INSERT INTO log (day, started_at, ended_at, focus_secs, outcome, task, category, plan, flight, flown_km)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                day.to_string(),
                done.started_at,
                done.ended_at,
                done.focus_secs,
                done.outcome.name(),
                done.task,
                done.category,
                serde_json::to_string(&done.plan)?,
                done.flight.as_ref().map(serde_json::to_string).transpose()?,
                done.flown_km,
            ],
        )?;
        change.execute("DELETE FROM kept WHERE key = 'session'", [])?;
        change.commit()?;
        Ok(())
    }

    /// Newest first.
    pub fn log(&self, limit: u32, offset: u32) -> Result<Vec<LogEntry>> {
        let mut find = self.db.prepare(
            "SELECT id, started_at, ended_at, focus_secs, outcome, task, category, flight, flown_km
             FROM log ORDER BY started_at DESC, id DESC LIMIT ?1 OFFSET ?2",
        )?;
        let rows = find.query_map([limit, offset], |row| {
            Ok(LogEntry {
                id: row.get(0)?,
                started_at: row.get(1)?,
                ended_at: row.get(2)?,
                focus_secs: row.get(3)?,
                outcome: row.get(4)?,
                task: row.get(5)?,
                category: row.get(6)?,
                // An unreadable route shouldn't hide the session itself.
                flight: row
                    .get::<_, Option<String>>(7)?
                    .and_then(|text| serde_json::from_str(&text).ok()),
                flown_km: row.get(8)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Everything, newest first, for searching, statistics and export.
    pub fn whole_log(&self) -> Result<Vec<LogEntry>> {
        self.log(u32::MAX, 0)
    }

    pub fn delete_entry(&self, id: i64) -> Result<()> {
        self.db.execute("DELETE FROM log WHERE id = ?1", [id])?;
        Ok(())
    }

    /// Soonest first. One that can't be read is skipped, not deleted.
    pub fn departures(&self) -> Result<Vec<Departure>> {
        let mut find = self.db.prepare("SELECT id, body FROM departures")?;
        let rows = find.query_map([], |row| Ok((row.get(0)?, row.get::<_, String>(1)?)))?;
        let mut found = Vec::new();
        for row in rows {
            let (id, body) = row?;
            if let Ok(departure) = serde_json::from_str::<Departure>(&body) {
                found.push(Departure { id, ..departure });
            }
        }
        found.sort_by_key(|departure| (departure.missed, departure.at));
        Ok(found)
    }

    pub fn save_departure(&self, departure: &Departure) -> Result<()> {
        let id = (departure.id != 0).then_some(departure.id);
        self.db.execute(
            "INSERT INTO departures VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET body = ?2",
            params![id, serde_json::to_string(departure)?],
        )?;
        Ok(())
    }

    pub fn delete_departure(&self, id: i64) -> Result<()> {
        self.db
            .execute("DELETE FROM departures WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn stats(&self, today: NaiveDate) -> Result<Stats> {
        let mut find = self
            .db
            .prepare("SELECT day, sum(focus_secs) FROM log GROUP BY day")?;
        let rows = find.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get(1)?)))?;
        let mut days = BTreeMap::new();
        for row in rows {
            let (day, secs) = row?;
            if let Ok(day) = day.parse::<NaiveDate>() {
                days.insert(day, secs);
            }
        }
        let (sessions, longest) = self.db.query_row(
            "SELECT count(*), coalesce(max(focus_secs), 0) FROM log",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        Ok(stats::from_days(&days, sessions, longest, today))
    }
}

/// The log as a table for a spreadsheet, with a line of names on top.
pub fn to_csv(entries: &[LogEntry]) -> String {
    let field = |text: &str| {
        // A cell that begins like this would be run as a formula by spreadsheets.
        let text = if text.starts_with(['=', '+', '-', '@', '\t', '\r']) {
            format!("'{text}")
        } else {
            text.to_string()
        };
        if text.contains([',', '"', '\n', '\r']) {
            format!("\"{}\"", text.replace('"', "\"\""))
        } else {
            text
        }
    };
    let moment = |ms: i64| {
        DateTime::from_timestamp_millis(ms)
            .unwrap_or_default()
            .with_timezone(&Local)
            .format("%Y-%m-%d %H:%M:%S")
            .to_string()
    };
    let mut out = String::from(
        "started,ended,focus_minutes,outcome,task,category,flight,airline,aircraft,from,to,cabin,seat,kilometers,sound\r\n",
    );
    for entry in entries {
        let flight = entry.flight.as_ref();
        let of = |pick: fn(&Flight) -> String| flight.map(pick).unwrap_or_default();
        let cells = [
            moment(entry.started_at),
            moment(entry.ended_at),
            format!("{:.1}", entry.focus_secs as f64 / 60.0),
            entry.outcome.clone(),
            entry.task.clone(),
            entry.category.clone(),
            of(|f| f.number.clone()),
            of(|f| f.airline_name.clone()),
            of(|f| f.aircraft.clone()),
            of(|f| f.from.code.clone()),
            of(|f| f.to.code.clone()),
            of(|f| format!("{:?}", f.cabin)),
            of(|f| f.seat_number.clone().unwrap_or_default()),
            entry.flown_km.map(|km| km.to_string()).unwrap_or_default(),
            of(|f| f.sound.clone().unwrap_or_default()),
        ];
        out.push_str(&cells.map(|cell| field(&cell)).join(","));
        out.push_str("\r\n");
    }
    out
}

/// Settings as a file to keep or share.
pub fn to_text(preferences: &Preferences) -> Result<String> {
    Ok(serde_json::to_string_pretty(preferences)?)
}

/// `None` if `text` holds no setting that AeroFlow knows.
pub fn from_text(text: &str) -> Option<Preferences> {
    let value: serde_json::Value = serde_json::from_str(text).ok()?;
    let known = serde_json::to_value(Preferences::default()).ok()?;
    let any = value
        .as_object()?
        .keys()
        .any(|key| known.get(key).is_some());
    any.then(|| Preferences::from_value(&value))
}

pub fn local_day(ms: i64) -> NaiveDate {
    DateTime::from_timestamp_millis(ms)
        .unwrap_or_default()
        .with_timezone(&Local)
        .date_naive()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{plan::Plan, preferences::Theme};

    const T0: i64 = 1_790_000_000_000;

    fn session() -> Session {
        Session::start("Essay", "Study", Plan::Countdown { secs: 1500 }, T0).expect("valid")
    }

    #[test]
    fn everything_is_still_there_after_reopening() {
        let path = std::env::temp_dir().join(format!("aeroflow-test-{}.db", std::process::id()));
        {
            let mut store = Store::open(&path).expect("opens");
            let done = session().finish(T0 + 1_500_000).expect("done");
            store.finish(&done).expect("logs");
            store.save_session(&session()).expect("saves");
            let mine = Preferences {
                theme: Theme::Arctic,
                ..Default::default()
            };
            store.save_preferences(&mine).expect("saves");
        }
        let store = Store::open(&path).expect("reopens");
        assert_eq!(store.session().expect("reads"), Some(session()));
        assert_eq!(store.preferences().expect("reads").theme, Theme::Arctic);
        assert_eq!(store.log(10, 0).expect("reads").len(), 1);
        drop(store);
        for end in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(format!("{}{end}", path.display()));
        }
    }

    #[test]
    fn finishing_moves_the_session_to_the_log() {
        let mut store = Store::in_memory().expect("opens");
        store.save_session(&session()).expect("saves");
        let done = session().finish(T0 + 1_500_000).expect("done");
        store.finish(&done).expect("logs");
        assert_eq!(store.session().expect("reads"), None);
        let stats = store.stats(local_day(T0)).expect("counts");
        assert_eq!(
            (stats.today_secs, stats.sessions, stats.streak),
            (1500, 1, 1)
        );
        let entry = &store.log(1, 0).expect("reads")[0];
        assert_eq!(
            (entry.task.as_str(), entry.outcome.as_str()),
            ("Essay", "completed")
        );
    }

    #[test]
    fn data_from_the_first_version_is_kept() {
        let db = Connection::open_in_memory().expect("opens");
        db.execute_batch(MIGRATIONS[0]).expect("first version");
        db.execute_batch(
            "INSERT INTO log VALUES (1, '2026-12-23', 1, 2, 1500, 'completed', 'Old', '', '{}');
             PRAGMA user_version = 1;",
        )
        .expect("an old entry");
        let mut store = Store::prepare(db).expect("moves on");
        let old = &store.log(9, 0).expect("reads")[0];
        assert_eq!((old.task.as_str(), &old.flight), ("Old", &None));

        let flight = crate::flight::tests::flight();
        let session = session().with_flight(flight.clone()).expect("valid");
        store
            .finish(&session.finish(T0 + 1_500_000).expect("done"))
            .expect("logs");
        let new = &store.log(9, 0).expect("reads")[0];
        assert_eq!(new.flight, Some(flight));
        assert!(new.flown_km > Some(5800));
    }

    #[test]
    fn departures_come_back_in_order() {
        let store = Store::in_memory().expect("opens");
        let make = |at| Departure {
            id: 0,
            at,
            days: vec![],
            task: "Essay".into(),
            category: String::new(),
            plan: Plan::Countdown { secs: 1500 },
            flight: None,
            missed: false,
        };
        store.save_departure(&make(T0 + 5)).expect("saves");
        store.save_departure(&make(T0 + 1)).expect("saves");
        let found = store.departures().expect("reads");
        assert_eq!(
            found.iter().map(|d| d.at).collect::<Vec<_>>(),
            [T0 + 1, T0 + 5]
        );
        let later = Departure {
            at: T0 + 9,
            ..found[0].clone()
        };
        store.save_departure(&later).expect("replaces");
        assert_eq!(store.departures().expect("reads").len(), 2);
        store.delete_departure(later.id).expect("deletes");
        assert_eq!(store.departures().expect("reads").len(), 1);
    }

    #[test]
    fn a_table_survives_strange_names() {
        let mut store = Store::in_memory().expect("opens");
        let tricky = Session::start(
            "=SUM(A1), \"quoted\"",
            "",
            Plan::Countdown { secs: 1500 },
            T0,
        )
        .and_then(|s| s.with_flight(crate::flight::tests::flight()))
        .expect("valid");
        store
            .finish(&tricky.finish(T0 + 1_500_000).expect("done"))
            .expect("logs");
        let text = to_csv(&store.whole_log().expect("reads"));
        let line = text.lines().nth(1).expect("one entry");
        assert!(line.contains("\"'=SUM(A1), \"\"quoted\"\"\""), "{line}");
        assert!(line.contains("AMS,JFK,Economy,23A"), "{line}");
        store.delete_entry(1).expect("deletes");
        assert!(store.whole_log().expect("reads").is_empty());
    }

    #[test]
    fn only_a_settings_file_can_be_imported() {
        let mine = Preferences {
            theme: Theme::Sunset,
            ..Default::default()
        };
        let text = to_text(&mine).expect("writes");
        assert_eq!(from_text(&text), Some(mine));
        assert_eq!(from_text("{\"name2\": 1}"), None);
        assert_eq!(from_text("[]"), None);
        assert_eq!(from_text("not json"), None);
    }

    #[test]
    fn data_from_a_newer_version_is_left_alone() {
        let db = Connection::open_in_memory().expect("opens");
        db.pragma_update(None, "user_version", 99).expect("sets");
        assert!(matches!(Store::prepare(db), Err(StoreError::TooNew)));
    }
}
