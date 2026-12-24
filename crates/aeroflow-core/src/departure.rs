//! Sessions that start by themselves at a set time, once or on certain days of the week.

use chrono::{DateTime, Datelike, Days, Local, NaiveTime, TimeZone};
use serde::{Deserialize, Serialize};

use crate::{flight::Flight, plan::Plan};

/// Whoever isn't there by then has missed it. Starting much later would log time nobody worked.
pub const GATE_CLOSES_MS: i64 = 10 * 60_000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Departure {
    /// 0 for one that isn't saved yet.
    #[serde(default)]
    pub id: i64,
    /// The next time it leaves, in milliseconds since 1970.
    pub at: i64,
    /// Days it repeats on, 0 for Monday to 6 for Sunday. Empty: only once.
    pub days: Vec<u8>,
    pub task: String,
    pub category: String,
    pub plan: Plan,
    pub flight: Option<Flight>,
    /// A single one that nobody was there for.
    #[serde(default)]
    pub missed: bool,
}

impl Departure {
    pub fn check(&self, now: i64) -> Result<(), String> {
        self.plan.check()?;
        if let Some(flight) = &self.flight {
            flight.check()?;
            if self.plan == Plan::Open {
                return Err("A flight with a destination needs an end.".into());
            }
        }
        if self.days.iter().any(|&day| day > 6) {
            return Err("That isn't a day of the week.".into());
        }
        if self.at <= now && self.days.is_empty() {
            return Err("Choose a time that is still to come.".into());
        }
        if self.at > now + 366 * 86_400_000 {
            return Err("Departures can be planned up to a year ahead.".into());
        }
        Ok(())
    }

    /// When it leaves after `now`: the same time of day on one of its days. `None` if it doesn't repeat.
    pub fn next_after(&self, now: i64) -> Option<i64> {
        let time = local(self.at)?.time();
        let today = local(now)?.date_naive();
        (0..=7).find_map(|ahead| {
            let day = today.checked_add_days(Days::new(ahead))?;
            let weekday = day.weekday().num_days_from_monday() as u8;
            if !self.days.contains(&weekday) {
                return None;
            }
            let at = on(day.and_time(time), time)?;
            (at > now).then_some(at)
        })
    }
}

fn local(ms: i64) -> Option<DateTime<Local>> {
    Local.timestamp_millis_opt(ms).single()
}

/// When clocks are set forward, the hour that is skipped doesn't exist. Then it leaves an hour later.
fn on(moment: chrono::NaiveDateTime, _time: NaiveTime) -> Option<i64> {
    Local
        .from_local_datetime(&moment)
        .earliest()
        .or_else(|| {
            Local
                .from_local_datetime(&(moment + chrono::Duration::hours(1)))
                .earliest()
        })
        .map(|at| at.timestamp_millis())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(day: u32, hour: u32, minute: u32) -> i64 {
        Local
            .with_ymd_and_hms(2026, 12, day, hour, minute, 0)
            .earliest()
            .expect("a real time")
            .timestamp_millis()
    }

    fn departure(days: &[u8]) -> Departure {
        Departure {
            id: 1,
            at: at(21, 9, 30),
            days: days.to_vec(),
            task: String::new(),
            category: String::new(),
            plan: Plan::Countdown { secs: 1500 },
            flight: None,
            missed: false,
        }
    }

    #[test]
    fn repeats_on_its_own_days_at_the_same_time() {
        // 21 December 2026 is a Monday.
        let weekdays = departure(&[0, 1, 2, 3, 4]);
        assert_eq!(weekdays.next_after(at(21, 9, 30)), Some(at(22, 9, 30)));
        assert_eq!(weekdays.next_after(at(25, 12, 0)), Some(at(28, 9, 30)));
        assert_eq!(
            departure(&[0]).next_after(at(21, 9, 30)),
            Some(at(28, 9, 30))
        );
        assert_eq!(departure(&[]).next_after(at(21, 9, 30)), None);
        // Later on the same day still counts.
        assert_eq!(weekdays.next_after(at(23, 8, 0)), Some(at(23, 9, 30)));
    }

    #[test]
    fn only_sensible_ones_are_accepted() {
        let now = at(20, 12, 0);
        assert!(departure(&[]).check(now).is_ok());
        assert!(departure(&[]).check(at(22, 0, 0)).is_err(), "in the past");
        assert!(departure(&[7]).check(now).is_err());
        let far = Departure {
            at: now + 400 * 86_400_000,
            ..departure(&[])
        };
        assert!(far.check(now).is_err());
        let endless = Departure {
            plan: Plan::Open,
            flight: Some(crate::flight::tests::flight()),
            ..departure(&[])
        };
        assert!(endless.check(now).is_err());
    }
}
