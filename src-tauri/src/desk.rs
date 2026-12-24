//! Owns the session and the data file. The interface only ever sees copies.

use std::{path::Path, time::Instant};

use aeroflow_core::{Finished, Outcome, PhaseKind, Preferences, Session, Store};
use chrono::Utc;

/// How often a running session notes that the app is still alive.
const SEEN_EVERY_MS: i64 = 10_000;
/// Smaller jumps than this are Windows keeping its clock on time.
const CLOCK_JUMP_MS: i64 = 2_000;

pub struct Desk {
    pub store: Store,
    pub session: Option<Session>,
    phase: Option<usize>,
    /// The two clocks at the same moment: one can be set by the user, the other can't.
    anchor: (Instant, i64),
}

pub enum Event {
    Landed(Box<Finished>),
    Phase(PhaseKind),
    /// The computer's clock was changed, so what the interface shows is out of date.
    ClockChanged,
}

impl Desk {
    pub fn open(path: &Path) -> Result<Self, String> {
        let store = Store::open(path).map_err(|error| error.to_string())?;
        let mut session = store.session().unwrap_or_else(|error| {
            log::error!("the session in progress couldn't be read: {error}");
            None
        });
        let now = Utc::now().timestamp_millis();
        if let Some(session) = &mut session {
            session.recover(now);
            store
                .save_session(session)
                .map_err(|error| error.to_string())?;
        }
        let mut desk = Self {
            store,
            session,
            phase: None,
            anchor: (Instant::now(), now),
        };
        desk.phase = desk.current_phase(now);
        Ok(desk)
    }

    /// The time, after moving the session along if someone has set the clock.
    pub fn now(&mut self) -> i64 {
        self.sync_clock().0
    }

    fn sync_clock(&mut self) -> (i64, bool) {
        let now = Utc::now().timestamp_millis();
        let really_passed = self.anchor.0.elapsed().as_millis() as i64;
        let jump = now - self.anchor.1 - really_passed;
        self.anchor = (Instant::now(), now);
        let jumped = jump.abs() > CLOCK_JUMP_MS;
        if jumped && let Some(session) = &mut self.session {
            log::info!("the clock moved by {jump} ms; the session moves along");
            session.shift(jump);
            self.save();
        }
        (now, jumped)
    }

    fn current_phase(&self, now: i64) -> Option<usize> {
        let session = self.session.as_ref()?;
        session.plan.phase_at(session.elapsed_ms(now) / 1000)
    }

    pub fn save(&self) {
        if let Some(session) = &self.session
            && let Err(error) = self.store.save_session(session)
        {
            log::error!("the session couldn't be saved: {error}");
        }
    }

    pub fn begin(&mut self, session: Session) -> Result<(), String> {
        self.store
            .save_session(&session)
            .map_err(|error| error.to_string())?;
        self.session = Some(session);
        self.phase = Some(0);
        Ok(())
    }

    /// Changes the session in progress and saves it.
    pub fn change(&mut self, change: impl FnOnce(&mut Session, i64)) -> Result<(), String> {
        let now = self.now();
        let session = self
            .session
            .as_mut()
            .ok_or("There is no session in progress.")?;
        change(session, now);
        self.store
            .save_session(session)
            .map_err(|error| error.to_string())?;
        self.phase = self.current_phase(now);
        Ok(())
    }

    /// Ends the session. `None` if it was too short to keep.
    pub fn end(&mut self) -> Result<Option<Finished>, String> {
        let now = self.now();
        let Some(session) = &self.session else {
            return Ok(None);
        };
        let done = session.finish(now);
        match &done {
            Some(done) => self.store.finish(done),
            None => self.store.drop_session(),
        }
        .map_err(|error| error.to_string())?;
        self.session = None;
        self.phase = None;
        Ok(done)
    }

    /// Called twice a second, whether or not the window is visible.
    pub fn tick(&mut self) -> Option<Event> {
        let (now, jumped) = self.sync_clock();
        let session = self.session.as_mut()?;
        if session.paused_at.is_some() {
            return jumped.then_some(Event::ClockChanged);
        }
        if session.is_over(now) {
            return match self.end() {
                Ok(done) => done.map(|done| Event::Landed(Box::new(done))),
                Err(error) => {
                    // Kept as it is, so the next tick tries again.
                    log::error!("a finished session couldn't be saved: {error}");
                    None
                }
            };
        }
        if now - session.last_seen >= SEEN_EVERY_MS {
            session.last_seen = now;
            self.save();
        }
        let phase = self.current_phase(now);
        if phase != self.phase {
            self.phase = phase;
            let phases = self.session.as_ref()?.plan.phases();
            return Some(Event::Phase(phases.get(phase?)?.kind));
        }
        jumped.then_some(Event::ClockChanged)
    }

    pub fn is_running(&self) -> bool {
        self.session
            .as_ref()
            .is_some_and(|session| session.paused_at.is_none())
    }

    pub fn preferences(&self) -> Preferences {
        self.store.preferences().unwrap_or_else(|error| {
            log::error!("the settings couldn't be read: {error}");
            Preferences::default()
        })
    }

    /// Before leaving, so reopening soon after continues without a gap.
    pub fn leave(&mut self) {
        let now = self.now();
        if let Some(session) = &mut self.session {
            session.last_seen = now;
        }
        self.save();
    }
}

pub fn words_for(event: &Event) -> Option<(String, String)> {
    match event {
        Event::Landed(done) if done.outcome == Outcome::Completed => {
            let minutes = done.focus_secs / 60;
            let unit = if minutes == 1 { "minute" } else { "minutes" };
            let body = if done.task.is_empty() {
                format!("{minutes} {unit} of focus logged.")
            } else {
                format!("{minutes} {unit} of focus on {}.", done.task)
            };
            let title = match &done.flight {
                Some(flight) => format!("Welcome to {}", flight.to.city),
                None => "You've landed".into(),
            };
            Some((title, body))
        }
        Event::Phase(PhaseKind::Focus) => {
            Some(("Back to focus".into(), "The break is over.".into()))
        }
        Event::Phase(PhaseKind::ShortBreak) => Some((
            "Short break".into(),
            "Look away from the screen for a bit.".into(),
        )),
        Event::Phase(PhaseKind::LongBreak) => {
            Some(("Long break".into(), "Get up and stretch your legs.".into()))
        }
        _ => None,
    }
}
