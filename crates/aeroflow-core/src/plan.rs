//! What a session is meant to be: how long, and with which breaks.

use serde::{Deserialize, Serialize};

pub const MIN_SECS: i64 = 60;
pub const MAX_SECS: i64 = 18 * 3600;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Plan {
    /// Counts down one block of focus.
    Countdown { secs: i64 },
    /// Counts up until it is ended.
    Open,
    /// Focus blocks with breaks between them. There is no break after the last block.
    Pomodoro {
        focus: i64,
        short: i64,
        long: i64,
        #[serde(rename = "longEvery")]
        long_every: u32,
        rounds: u32,
    },
    /// Blocks in the user's own order.
    Custom { blocks: Vec<Phase> },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PhaseKind {
    Focus,
    ShortBreak,
    LongBreak,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Phase {
    pub kind: PhaseKind,
    pub secs: i64,
}

impl Plan {
    /// Plans can come from outside (settings files, the interface), so check them once here.
    pub fn check(&self) -> Result<(), String> {
        let within = |secs: i64| (MIN_SECS..=MAX_SECS).contains(&secs);
        let fine = match self {
            Plan::Open => true,
            Plan::Countdown { secs } => within(*secs),
            Plan::Custom { blocks } => {
                (1..=24).contains(&blocks.len())
                    && blocks.iter().all(|block| within(block.secs))
                    && blocks.iter().any(|block| block.kind == PhaseKind::Focus)
                    && within(blocks.iter().map(|block| block.secs).sum())
            }
            Plan::Pomodoro {
                focus,
                short,
                long,
                long_every,
                rounds,
            } => {
                [*focus, *short, *long].into_iter().all(within)
                    && (1..=12).contains(rounds)
                    && (1..=12).contains(long_every)
            }
        };
        if fine {
            Ok(())
        } else {
            Err(
                "A session lasts between 1 minute and 18 hours, with 1 to 12 rounds or 24 blocks."
                    .into(),
            )
        }
    }

    /// Every block in order. Empty for a session without an end.
    pub fn phases(&self) -> Vec<Phase> {
        match *self {
            Plan::Open => vec![],
            Plan::Custom { ref blocks } => blocks.clone(),
            Plan::Countdown { secs } => vec![Phase {
                kind: PhaseKind::Focus,
                secs,
            }],
            Plan::Pomodoro {
                focus,
                short,
                long,
                long_every,
                rounds,
            } => {
                let mut phases = Vec::new();
                for round in 1..=rounds {
                    phases.push(Phase {
                        kind: PhaseKind::Focus,
                        secs: focus,
                    });
                    if round < rounds {
                        let is_long = round % long_every == 0;
                        phases.push(Phase {
                            kind: if is_long {
                                PhaseKind::LongBreak
                            } else {
                                PhaseKind::ShortBreak
                            },
                            secs: if is_long { long } else { short },
                        });
                    }
                }
                phases
            }
        }
    }

    pub fn total_secs(&self) -> Option<i64> {
        match self {
            Plan::Open => None,
            _ => Some(self.phases().iter().map(|phase| phase.secs).sum()),
        }
    }

    /// The part of `elapsed` that was focus rather than breaks.
    pub fn focus_secs(&self, elapsed: i64) -> i64 {
        if *self == Plan::Open {
            return elapsed;
        }
        let mut left = elapsed;
        let mut focused = 0;
        for phase in self.phases() {
            let spent = left.min(phase.secs);
            if phase.kind == PhaseKind::Focus {
                focused += spent;
            }
            left -= spent;
        }
        focused
    }

    /// Which block `elapsed` falls in. `None` for open sessions and once everything is over.
    pub fn phase_at(&self, elapsed: i64) -> Option<usize> {
        let mut end = 0;
        self.phases().iter().position(|phase| {
            end += phase.secs;
            elapsed < end
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const POMODORO: Plan = Plan::Pomodoro {
        focus: 1500,
        short: 300,
        long: 900,
        long_every: 2,
        rounds: 4,
    };

    #[test]
    fn pomodoro_alternates_and_ends_on_focus() {
        use PhaseKind::*;
        let kinds: Vec<_> = POMODORO.phases().iter().map(|p| p.kind).collect();
        assert_eq!(
            kinds,
            [
                Focus, ShortBreak, Focus, LongBreak, Focus, ShortBreak, Focus
            ]
        );
        assert_eq!(POMODORO.total_secs(), Some(4 * 1500 + 300 + 900 + 300));
    }

    #[test]
    fn breaks_are_not_focus() {
        assert_eq!(POMODORO.focus_secs(1500), 1500);
        assert_eq!(POMODORO.focus_secs(1700), 1500);
        assert_eq!(POMODORO.focus_secs(1810), 1510);
        assert_eq!(POMODORO.focus_secs(99_999), 6000);
        assert_eq!(Plan::Open.focus_secs(42), 42);
    }

    #[test]
    fn a_block_starts_exactly_when_the_last_one_ends() {
        assert_eq!(POMODORO.phase_at(1499), Some(0));
        assert_eq!(POMODORO.phase_at(1500), Some(1));
        assert_eq!(POMODORO.phase_at(99_999), None);
    }

    #[test]
    fn own_blocks_keep_their_order() {
        let block = |kind, secs| Phase { kind, secs };
        let mine = Plan::Custom {
            blocks: vec![
                block(PhaseKind::ShortBreak, 300),
                block(PhaseKind::Focus, 3000),
                block(PhaseKind::LongBreak, 1200),
                block(PhaseKind::Focus, 1500),
            ],
        };
        assert!(mine.check().is_ok());
        assert_eq!(mine.total_secs(), Some(6000));
        assert_eq!(mine.focus_secs(300 + 100), 100);
        assert_eq!(mine.phase_at(3300), Some(2));
        let text = serde_json::to_string(&mine).expect("works");
        assert_eq!(serde_json::from_str::<Plan>(&text).expect("works"), mine);
        for bad in [
            vec![],
            vec![block(PhaseKind::LongBreak, 600)],
            vec![block(PhaseKind::Focus, 5)],
        ] {
            assert!(Plan::Custom { blocks: bad }.check().is_err());
        }
    }

    #[test]
    fn impossible_plans_are_refused() {
        assert!(Plan::Countdown { secs: 0 }.check().is_err());
        assert!(Plan::Countdown { secs: -60 }.check().is_err());
        assert!(Plan::Countdown { secs: 1500 }.check().is_ok());
        let Plan::Pomodoro {
            focus,
            short,
            long,
            rounds,
            ..
        } = POMODORO
        else {
            unreachable!()
        };
        let never = Plan::Pomodoro {
            focus,
            short,
            long,
            long_every: 0,
            rounds,
        };
        assert!(never.check().is_err());
    }
}
