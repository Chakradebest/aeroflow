//! Everything the interface may ask for.

use std::sync::{Mutex, PoisonError};

use aeroflow_core::{
    Departure, Finished, Flight, LogEntry, Plan, Preferences, Session, SessionView, Stats,
    store::local_day,
};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::desk::Desk;

/// The desk, or why the data file couldn't be opened.
pub struct Backend(pub Mutex<Result<Desk, String>>);

type Answer<T> = Result<T, String>;

impl Backend {
    pub fn with<T>(&self, work: impl FnOnce(&mut Desk) -> Answer<T>) -> Answer<T> {
        let mut desk = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        work(desk.as_mut().map_err(|error| error.clone())?)
    }
}

#[derive(Serialize)]
pub struct Boot {
    preferences: Preferences,
    session: Option<SessionView>,
    version: &'static str,
}

#[tauri::command]
pub fn boot(backend: State<Backend>) -> Answer<Boot> {
    log::info!("the interface is there");
    backend.with(|desk| {
        Ok(Boot {
            preferences: desk.preferences(),
            session: desk.session.as_ref().map(Session::view),
            version: env!("CARGO_PKG_VERSION"),
        })
    })
}

#[tauri::command]
pub fn preferences_save(
    app: AppHandle,
    backend: State<Backend>,
    preferences: tauri::ipc::Request<'_>,
) -> Answer<Preferences> {
    let tauri::ipc::InvokeBody::Json(body) = preferences.body() else {
        return Err("The settings weren't readable.".into());
    };
    let given = body.get("preferences").cloned().unwrap_or_default();
    backend.with(|desk| {
        let clean = Preferences::from_value(&given);
        let worn = desk.preferences().icon;
        desk.store
            .save_preferences(&clean)
            .map_err(|error| error.to_string())?;
        if clean.icon != worn {
            crate::icon::wear(&app, &clean.icon, true);
        }
        Ok(clean)
    })
}

/// `false` if the user closed the dialog.
#[tauri::command]
pub async fn preferences_export(app: AppHandle) -> Answer<bool> {
    let preferences = app.state::<Backend>().with(|desk| Ok(desk.preferences()))?;
    let chosen = app
        .dialog()
        .file()
        .set_file_name("aeroflow-settings.json")
        .add_filter("AeroFlow settings", &["json"])
        .blocking_save_file();
    let Some(path) = chosen.and_then(|path| path.into_path().ok()) else {
        return Ok(false);
    };
    let text = aeroflow_core::store::to_text(&preferences).map_err(|error| error.to_string())?;
    std::fs::write(&path, text)
        .map_err(|error| format!("Couldn't write {}: {error}", path.display()))?;
    Ok(true)
}

#[tauri::command]
pub async fn preferences_import(app: AppHandle) -> Answer<Option<Preferences>> {
    let chosen = app
        .dialog()
        .file()
        .add_filter("AeroFlow settings", &["json"])
        .blocking_pick_file();
    let Some(path) = chosen.and_then(|path| path.into_path().ok()) else {
        return Ok(None);
    };
    let text = std::fs::read_to_string(&path)
        .map_err(|error| format!("Couldn't read {}: {error}", path.display()))?;
    let preferences = aeroflow_core::store::from_text(&text)
        .ok_or("That file doesn't hold AeroFlow settings. Nothing was changed.")?;
    app.state::<Backend>().with(|desk| {
        desk.store
            .save_preferences(&preferences)
            .map_err(|error| error.to_string())
    })?;
    crate::icon::wear(&app, &preferences.icon, true);
    Ok(Some(preferences))
}

fn announce(app: &AppHandle, desk: &Desk) -> Option<SessionView> {
    let view = desk.session.as_ref().map(Session::view);
    if let Err(error) = app.emit("session", &view) {
        log::error!("the interface couldn't be told about the session: {error}");
    }
    view
}

#[tauri::command]
pub fn session_start(
    app: AppHandle,
    backend: State<Backend>,
    task: String,
    category: String,
    plan: Plan,
    flight: Option<Flight>,
) -> Answer<Option<SessionView>> {
    backend.with(|desk| {
        if desk.session.is_some() {
            return Err("A session is already in progress. End it before starting another.".into());
        }
        let mut session = Session::start(&task, &category, plan, desk.now())?;
        if let Some(flight) = flight {
            session = session.with_flight(flight)?;
        }
        desk.begin(session)?;
        Ok(announce(&app, desk))
    })
}

#[tauri::command]
pub fn session_pause(app: AppHandle, backend: State<Backend>) -> Answer<Option<SessionView>> {
    backend.with(|desk| {
        desk.change(Session::pause)?;
        Ok(announce(&app, desk))
    })
}

#[tauri::command]
pub fn session_resume(
    app: AppHandle,
    backend: State<Backend>,
    count_away: bool,
) -> Answer<Option<SessionView>> {
    backend.with(|desk| {
        desk.change(|session, now| session.resume(now, count_away))?;
        Ok(announce(&app, desk))
    })
}

#[tauri::command]
pub fn session_restart(app: AppHandle, backend: State<Backend>) -> Answer<Option<SessionView>> {
    backend.with(|desk| {
        desk.change(Session::restart)?;
        Ok(announce(&app, desk))
    })
}

#[tauri::command]
pub fn session_end(app: AppHandle, backend: State<Backend>) -> Answer<Option<Finished>> {
    backend.with(|desk| {
        let done = desk.end()?;
        announce(&app, desk);
        Ok(done)
    })
}

#[derive(Serialize)]
pub struct Summary {
    stats: Stats,
    recent: Vec<LogEntry>,
}

#[tauri::command]
pub fn summary(backend: State<Backend>) -> Answer<Summary> {
    backend.with(|desk| {
        let today = local_day(desk.now());
        let read = || {
            Ok::<_, aeroflow_core::StoreError>(Summary {
                stats: desk.store.stats(today)?,
                recent: desk.store.log(3, 0)?,
            })
        };
        read().map_err(|error| error.to_string())
    })
}

#[tauri::command]
pub fn log_all(backend: State<Backend>) -> Answer<Vec<LogEntry>> {
    backend.with(|desk| desk.store.whole_log().map_err(|error| error.to_string()))
}

#[tauri::command]
pub fn log_delete(backend: State<Backend>, id: i64) -> Answer<()> {
    backend.with(|desk| {
        desk.store
            .delete_entry(id)
            .map_err(|error| error.to_string())
    })
}

/// The whole log as a table or as JSON. `false` if the user closed the dialog.
#[tauri::command]
pub async fn log_export(app: AppHandle, table: bool) -> Answer<bool> {
    let entries = app
        .state::<Backend>()
        .with(|desk| desk.store.whole_log().map_err(|error| error.to_string()))?;
    let (name, kind, end) = if table {
        ("aeroflow-flightlog.csv", "Table", "csv")
    } else {
        ("aeroflow-flightlog.json", "JSON", "json")
    };
    let chosen = app
        .dialog()
        .file()
        .set_file_name(name)
        .add_filter(kind, &[end])
        .blocking_save_file();
    let Some(path) = chosen.and_then(|path| path.into_path().ok()) else {
        return Ok(false);
    };
    let text = if table {
        // The mark in front tells Excel that this is UTF-8.
        format!("\u{feff}{}", aeroflow_core::store::to_csv(&entries))
    } else {
        serde_json::to_string_pretty(&entries).map_err(|error| error.to_string())?
    };
    std::fs::write(&path, text)
        .map_err(|error| format!("Couldn't write {}: {error}", path.display()))?;
    Ok(true)
}

#[tauri::command]
pub fn departures(backend: State<Backend>) -> Answer<Vec<Departure>> {
    backend.with(|desk| desk.store.departures().map_err(|error| error.to_string()))
}

#[tauri::command]
pub fn departure_save(backend: State<Backend>, departure: Departure) -> Answer<Vec<Departure>> {
    backend.with(|desk| {
        let now = desk.now();
        let mut departure = departure;
        // For one that repeats, only the time of day matters.
        if let Some(at) = departure.next_after(now) {
            departure.at = at;
        }
        departure.missed = false;
        departure.task = departure.task.trim().chars().take(120).collect();
        departure.check(now)?;
        desk.store
            .save_departure(&departure)
            .map_err(|error| error.to_string())?;
        desk.look_ahead();
        desk.store.departures().map_err(|error| error.to_string())
    })
}

#[tauri::command]
pub fn departure_delete(backend: State<Backend>, id: i64) -> Answer<Vec<Departure>> {
    backend.with(|desk| {
        desk.store
            .delete_departure(id)
            .map_err(|error| error.to_string())?;
        desk.look_ahead();
        desk.store.departures().map_err(|error| error.to_string())
    })
}

/// A small window that stays above the others. Not on the main thread, where making a window would wait
/// for itself.
#[tauri::command]
pub async fn panel_show(app: AppHandle) -> Answer<()> {
    if let Some(panel) = app.get_webview_window("panel") {
        return panel.set_focus().map_err(|error| error.to_string());
    }
    let mut maker = tauri::WebviewWindowBuilder::new(
        &app,
        "panel",
        tauri::WebviewUrl::App("index.html#panel".into()),
    )
    .title("AeroFlow panel")
    .inner_size(312.0, 96.0)
    .resizable(false)
    .maximizable(false)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true);
    // The same options as the main window, or Windows refuses to share the browser between them.
    #[cfg(windows)]
    if let Some(options) = app
        .config()
        .app
        .windows
        .first()
        .and_then(|main| main.additional_browser_args.as_ref())
    {
        maker = maker.additional_browser_args(options);
    }
    maker = maker.shadow(true);
    maker.build().map(drop).map_err(|error| error.to_string())
}

/// From the panel back to the whole app.
#[tauri::command]
pub fn main_show(app: AppHandle) {
    crate::show(&app);
}

/// For src/lib/journal.ts: a line in the log file from the interface.
#[tauri::command]
pub fn note(level: log::Level, text: String) {
    let line: String = text.chars().take(1500).collect();
    log::log!(target: "interface", level, "{line}");
}

/// Opens AeroFlow's folder in the file manager.
#[tauri::command]
pub fn open_data_folder(app: AppHandle) -> Answer<()> {
    let folder = crate::data_folder(&app)?;
    let manager = if cfg!(windows) {
        "explorer"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    std::process::Command::new(manager)
        .arg(folder)
        .spawn()
        .map(drop)
        .map_err(|error| error.to_string())
}
