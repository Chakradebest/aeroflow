//! One focus session. Its time is worked out from timestamps, never by counting ticks,
//! so a slow, hidden or restarted app can't make it drift.

use serde::{Deserialize, Serialize};

use crate::{
    flight::Flight,
    plan::{Phase, Plan},
};

/// Sessions ended sooner than this aren't kept.
pub const WORTH_KEEPING_SECS: i64 = 60;
/// Longer than this without a sign of life means the app was closed, not just busy.
const AWAY_MS: i64 = 45_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    Completed,
    EndedEarly,
}

impl Outcome {
    pub fn name(self) -> &'static str {
        match self {
            Outcome::Completed => "completed",
            Outcome::EndedEarly => "endedEarly",
        }
    }
}

/// The session in progress. Times are milliseconds since 1970, UTC.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub task: String,
    pub category: String,
    pub plan: Plan,
    pub started_at: i64,
    /// All finished pauses together.
    pub paused_ms: i64,
    pub paused_at: Option<i64>,
    /// Last moment the app is known to have been running.
    pub last_seen: i64,
    /// Paused because the app was closed, not by the user.
    pub interrupted: bool,
    /// Missing in sessions from before flights existed.
    #[serde(default)]
    pub flight: Option<Flight>,
}

/// What the interface needs, with the plan already worked out.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionView {
    #[serde(flatten)]
    pub session: Session,
    pub phases: Vec<Phase>,
    pub total_secs: Option<i64>,
}

/// A session that is over.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Finished {
    pub task: String,
    pub category: String,
    pub plan: Plan,
    pub started_at: i64,
    pub ended_at: i64,
    pub focus_secs: i64,
    pub outcome: Outcome,
    pub flight: Option<Flight>,
    /// How much of the route was flown.
    pub flown_km: Option<i64>,
}

impl Session {
    pub fn start(task: &str, category: &str, plan: Plan, now: i64) -> Result<Self, String> {
        plan.check()?;
        let short = |text: &str, most: usize| text.trim().chars().take(most).collect::<String>();
        Ok(Self {
            task: short(task, 120),
            category: short(category, 40),
            plan,
            started_at: now,
            paused_ms: 0,
            paused_at: None,
            last_seen: now,
            interrupted: false,
            flight: None,
        })
    }

    /// Makes it a flight. A flight has to land somewhere, so it needs an end.
    pub fn with_flight(mut self, flight: Flight) -> Result<Self, String> {
        flight.check()?;
        if self.plan.total_secs().is_none() {
            return Err("A flight needs a length. Choose one.".into());
        }
        self.flight = Some(flight);
        Ok(self)
    }

    pub fn elapsed_ms(&self, now: i64) -> i64 {
        let raw = (self.paused_at.unwrap_or(now) - self.started_at - self.paused_ms).max(0);
        match self.plan.total_secs() {
            Some(total) => raw.min(total * 1000),
            None => raw,
        }
    }

    pub fn is_over(&self, now: i64) -> bool {
        self.plan
            .total_secs()
            .is_some_and(|total| self.elapsed_ms(now) >= total * 1000)
    }

    pub fn pause(&mut self, now: i64) {
        if self.paused_at.is_none() && !self.is_over(now) {
            self.paused_at = Some(now.max(self.started_at));
        }
    }

    /// `count_away` keeps the time since the pause, for work that went on without the app.
    pub fn resume(&mut self, now: i64, count_away: bool) {
        if let Some(paused_at) = self.paused_at.take()
            && !count_away
        {
            self.paused_ms += (now - paused_at).max(0);
        }
        self.interrupted = false;
        self.last_seen = now;
    }

    pub fn restart(&mut self, now: i64) {
        self.started_at = now;
        self.paused_ms = 0;
        self.paused_at = None;
        self.interrupted = false;
        self.last_seen = now;
    }

    /// Someone changed the computer's clock by `by` ms. Move along, so nothing jumps.
    pub fn shift(&mut self, by: i64) {
        self.started_at += by;
        self.last_seen += by;
        if let Some(paused_at) = &mut self.paused_at {
            *paused_at += by;
        }
    }

    /// After loading: a session that ran while the app was closed waits where it was last seen.
    pub fn recover(&mut self, now: i64) {
        if self.paused_at.is_none() && now - self.last_seen > AWAY_MS {
            // It may have been nearly done. What was left still has to be flown.
            self.paused_at = Some(self.last_seen);
            self.interrupted = true;
        }
    }

    /// Ends it. `None` if it was too short to keep.
    pub fn finish(&self, now: i64) -> Option<Finished> {
        let elapsed = self.elapsed_ms(now) / 1000;
        let over = self.is_over(now);
        if !over && elapsed < WORTH_KEEPING_SECS {
            return None;
        }
        let ended_at = match self.plan.total_secs() {
            Some(total) if over => self.started_at + self.paused_ms + total * 1000,
            _ => self.paused_at.unwrap_or(now),
        };
        let flown_km = self
            .flight
            .as_ref()
            .zip(self.plan.total_secs())
            .map(|(flight, total)| {
                (flight.distance_km() * elapsed as f64 / total.max(1) as f64).round() as i64
            });
        Some(Finished {
            flight: self.flight.clone(),
            flown_km,
            task: self.task.clone(),
            category: self.category.clone(),
            plan: self.plan.clone(),
            started_at: self.started_at,
            ended_at,
            focus_secs: self.plan.focus_secs(elapsed),
            outcome: if over || self.plan == Plan::Open {
                Outcome::Completed
            } else {
                Outcome::EndedEarly
            },
        })
    }

    pub fn view(&self) -> SessionView {
        SessionView {
            phases: self.plan.phases(),
            total_secs: self.plan.total_secs(),
            session: self.clone(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const T0: i64 = 1_790_000_000_000;
    const MIN: i64 = 60_000;

    fn countdown(minutes: i64) -> Session {
        Session::start(
            " Essay ",
            "Study",
            Plan::Countdown { secs: minutes * 60 },
            T0,
        )
        .expect("a valid plan")
    }

    #[test]
    fn time_comes_from_the_clock_not_from_ticks() {
        let session = countdown(25);
        // Nothing ran in between: no ticks, no frames.
        assert_eq!(session.elapsed_ms(T0 + 17 * MIN + 123), 17 * MIN + 123);
        assert!(!session.is_over(T0 + 25 * MIN - 1));
        assert!(session.is_over(T0 + 25 * MIN));
        assert_eq!(session.elapsed_ms(T0 + 90 * MIN), 25 * MIN);
        assert_eq!(session.task, "Essay");
    }

    #[test]
    fn pauses_do_not_count() {
        let mut session = countdown(25);
        session.pause(T0 + 5 * MIN);
        session.pause(T0 + 6 * MIN); // Pressing it twice changes nothing.
        assert_eq!(session.elapsed_ms(T0 + 60 * MIN), 5 * MIN);
        session.resume(T0 + 65 * MIN, false);
        assert_eq!(session.elapsed_ms(T0 + 70 * MIN), 10 * MIN);
        session.pause(T0 + 70 * MIN);
        session.resume(T0 + 80 * MIN, false);
        assert!(session.is_over(T0 + 95 * MIN));
        let done = session.finish(T0 + 200 * MIN).expect("long enough");
        assert_eq!(done.ended_at, T0 + 95 * MIN);
        assert_eq!(done.focus_secs, 25 * 60);
        assert_eq!(done.outcome, Outcome::Completed);
    }

    #[test]
    fn closing_the_app_pauses_where_it_was_last_seen() {
        let mut session = countdown(25);
        session.last_seen = T0 + 10 * MIN;
        session.recover(T0 + 180 * MIN);
        assert!(session.interrupted);
        assert_eq!(session.elapsed_ms(T0 + 180 * MIN), 10 * MIN);

        let mut counted = session.clone();
        counted.resume(T0 + 180 * MIN, true);
        assert!(counted.is_over(T0 + 180 * MIN));

        session.resume(T0 + 180 * MIN, false);
        assert_eq!(session.elapsed_ms(T0 + 181 * MIN), 11 * MIN);
    }

    #[test]
    fn a_quick_restart_does_not_interrupt() {
        let mut session = countdown(25);
        session.last_seen = T0 + 10 * MIN;
        session.recover(T0 + 10 * MIN + 20_000);
        assert!(!session.interrupted && session.paused_at.is_none());
    }

    #[test]
    fn changing_the_clock_changes_nothing() {
        let mut session = countdown(25);
        let hour = 60 * MIN;
        for by in [hour, -2 * hour] {
            let before = session.elapsed_ms(T0 + 3 * MIN);
            let mut moved = session.clone();
            moved.shift(by);
            assert_eq!(moved.elapsed_ms(T0 + 3 * MIN + by), before);
        }
        session.pause(T0 + 4 * MIN);
        session.shift(hour);
        session.resume(T0 + hour + 9 * MIN, false);
        assert_eq!(session.elapsed_ms(T0 + hour + 10 * MIN), 5 * MIN);
    }

    #[test]
    fn ending_early_keeps_what_was_done_unless_it_was_nothing() {
        let session = countdown(25);
        assert_eq!(session.finish(T0 + 59_000), None);
        let done = session.finish(T0 + 12 * MIN).expect("long enough");
        assert_eq!((done.focus_secs, done.outcome), (720, Outcome::EndedEarly));
    }

    #[test]
    fn a_flight_covers_its_route_in_the_time_it_has() {
        let flight = crate::flight::tests::flight();
        let km = flight.distance_km().round() as i64;
        let session = countdown(100).with_flight(flight.clone()).expect("valid");
        let half = session.finish(T0 + 50 * MIN).expect("long enough");
        assert!((half.flown_km.expect("a flight") - km / 2).abs() <= 1);
        let all = session.finish(T0 + 300 * MIN).expect("long enough");
        assert_eq!(all.flown_km, Some(km));

        let open = Session::start("", "", Plan::Open, T0).expect("valid");
        assert!(open.with_flight(flight).is_err());
    }

    #[test]
    fn sessions_from_before_flights_still_load() {
        let mut value = serde_json::to_value(countdown(25)).expect("writes");
        value.as_object_mut().expect("an object").remove("flight");
        let old: Session = serde_json::from_value(value).expect("reads");
        assert_eq!(old, countdown(25));
    }

    #[test]
    fn an_open_session_never_ends_by_itself() {
        let session = Session::start("", "", Plan::Open, T0).expect("valid");
        assert!(!session.is_over(T0 + 1_000 * MIN));
        let done = session.finish(T0 + 30 * MIN).expect("long enough");
        assert_eq!((done.focus_secs, done.outcome), (1800, Outcome::Completed));
    }
}
