//! AeroFlow without its interface: everything here runs and is tested without a window.

pub mod departure;
pub mod flight;
pub mod plan;
pub mod preferences;
pub mod session;
pub mod stats;
pub mod store;

pub use departure::Departure;
pub use flight::Flight;
pub use plan::{Phase, PhaseKind, Plan};
pub use preferences::Preferences;
pub use session::{Finished, Outcome, Session, SessionView};
pub use stats::Stats;
pub use store::{LogEntry, Store, StoreError};
