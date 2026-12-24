//! Figures for the home screen, from days on which something was finished.

use std::collections::BTreeMap;

use chrono::{Datelike, Days, NaiveDate};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub today_secs: i64,
    /// Monday to Sunday of this week.
    pub week_secs: [i64; 7],
    /// Days in a row with focus, up to today. Today not being done yet doesn't break it.
    pub streak: u32,
    pub total_secs: i64,
    pub sessions: i64,
    pub longest_secs: i64,
}

pub fn from_days(
    days: &BTreeMap<NaiveDate, i64>,
    sessions: i64,
    longest_secs: i64,
    today: NaiveDate,
) -> Stats {
    let on = |day: Option<NaiveDate>| day.and_then(|day| days.get(&day)).copied().unwrap_or(0);
    let monday = today.checked_sub_days(Days::new(today.weekday().num_days_from_monday().into()));
    let mut week_secs = [0; 7];
    for (offset, secs) in week_secs.iter_mut().enumerate() {
        *secs = on(monday.and_then(|day| day.checked_add_days(Days::new(offset as u64))));
    }
    let mut streak = 0;
    let mut day = Some(today);
    if on(day) == 0 {
        day = today.pred_opt();
    }
    while on(day) > 0 {
        streak += 1;
        day = day.and_then(|day| day.pred_opt());
    }
    Stats {
        today_secs: on(Some(today)),
        week_secs,
        streak,
        total_secs: days.values().sum(),
        sessions,
        longest_secs,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn day(d: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, 12, d).expect("a real day")
    }

    #[test]
    fn a_week_starts_on_monday() {
        // 21 December 2026 is a Monday.
        let days = BTreeMap::from([(day(20), 10), (day(21), 20), (day(23), 30)]);
        let stats = from_days(&days, 3, 30, day(23));
        assert_eq!(stats.week_secs, [20, 0, 30, 0, 0, 0, 0]);
        assert_eq!((stats.today_secs, stats.total_secs), (30, 60));
    }

    #[test]
    fn a_streak_survives_until_the_day_is_over() {
        let days = BTreeMap::from([(day(19), 5), (day(21), 5), (day(22), 5)]);
        assert_eq!(from_days(&days, 3, 5, day(22)).streak, 2);
        assert_eq!(from_days(&days, 3, 5, day(23)).streak, 2);
        assert_eq!(from_days(&days, 3, 5, day(24)).streak, 0);
    }
}
