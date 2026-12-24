//! Owns the session and the data file. The interface only ever sees copies.

use std::{path::Path, time::Instant};

use aeroflow_core::{
    Departure, Finished, Outcome, PhaseKind, Preferences, Session, Store, departure::GATE_CLOSES_MS,
};
use chrono::Utc;

/// How often a running session notes that the app is still alive.
const SEEN_EVERY_MS: i64 = 10_000;
/// Smaller jumps than this are Windows keeping its clock on time.
const CLOCK_JUMP_MS: i64 = 2_000;

pub struct Desk {
    pub store: Store,
    pub session: Option<Session>,
    phase: Option<usize>,
    /// The first one to leave, so that the file isn't read twice a second.
    next: Option<Departure>,
    /// The two clocks at the same moment: one can be set by the user, the other can't.
    anchor: (Instant, i64),
}

pub enum Event {
    Landed(Box<Finished>),
    Phase(PhaseKind),
    /// A planned departure left by itself.
    Boarded(Box<Departure>),
    Missed(Box<Departure>),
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
            next: None,
            anchor: (Instant::now(), now),
        };
        desk.phase = desk.current_phase(now);
        desk.look_ahead();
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

    /// Finds the next departure again, after the list changed.
    pub fn look_ahead(&mut self) {
        self.next = match self.store.departures() {
            Ok(all) => all.into_iter().find(|departure| !departure.missed),
            Err(error) => {
                log::error!("the planned departures couldn't be read: {error}");
                None
            }
        };
    }

    /// Lets a departure leave when its time has come. During another session it waits at the gate.
    fn depart(&mut self, now: i64) -> Option<Event> {
        let next = self.next.as_ref().filter(|next| next.at <= now)?;
        let late = now - next.at > GATE_CLOSES_MS;
        if self.session.is_some() && !late {
            return None;
        }
        let next = self.next.take()?;
        let kept = match next.next_after(now) {
            Some(at) => self.store.save_departure(&Departure { at, ..next.clone() }),
            None if late => self.store.save_departure(&Departure {
                missed: true,
                ..next.clone()
            }),
            None => self.store.delete_departure(next.id),
        };
        if let Err(error) = kept {
            log::error!("a planned departure couldn't be updated: {error}");
        }
        self.look_ahead();
        if late {
            return Some(Event::Missed(Box::new(next)));
        }
        let started = Session::start(&next.task, &next.category, next.plan.clone(), now)
            .and_then(|session| match &next.flight {
                Some(flight) => session.with_flight(flight.clone()),
                None => Ok(session),
            })
            .and_then(|session| self.begin(session));
        match started {
            Ok(()) => Some(Event::Boarded(Box::new(next))),
            Err(error) => {
                log::error!("a planned departure couldn't leave: {error}");
                None
            }
        }
    }

    /// Called twice a second, whether or not the window is visible.
    pub fn tick(&mut self) -> Option<Event> {
        let (now, jumped) = self.sync_clock();
        if let Some(event) = self.depart(now) {
            return Some(event);
        }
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

/// Where to, unless that is a surprise.
fn goal(flight: &aeroflow_core::Flight) -> &str {
    if flight.mystery {
        "a surprise"
    } else {
        &flight.to.city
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
        Event::Boarded(departure) => {
            let title = match &departure.flight {
                Some(flight) => format!("{} to {} has left", flight.number, goal(flight)),
                None => "Your session has started".into(),
            };
            let body = if departure.task.is_empty() {
                "As planned. Time to focus.".into()
            } else {
                format!("As planned: {}.", departure.task)
            };
            Some((title, body))
        }
        Event::Missed(departure) => Some((
            "Missed departure".into(),
            match &departure.flight {
                Some(flight) => {
                    format!("{} to {} left without you.", flight.number, goal(flight))
                }
                None => "A planned session wasn't started.".into(),
            },
        )),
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
