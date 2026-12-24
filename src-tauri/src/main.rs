#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod desk;
mod icon;
mod keys;
mod radar;
#[cfg(windows)]
mod shortcuts;

use std::{path::PathBuf, sync::Mutex, thread, time::Duration};

use commands::Backend;
use desk::Desk;
use tauri::{
    AppHandle, Emitter, Manager, RunEvent, WindowEvent,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_window_state::StateFlags;

/// Development builds can be pointed at a folder of their own, so tests never touch real data.
pub fn test_folder() -> Option<PathBuf> {
    cfg!(debug_assertions)
        .then(|| std::env::var_os("AEROFLOW_DATA_DIR"))
        .flatten()
        .map(PathBuf::from)
}

pub fn data_folder(app: &AppHandle) -> Result<PathBuf, String> {
    let folder = match test_folder() {
        Some(folder) => folder,
        None => app
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())?,
    };
    std::fs::create_dir_all(&folder)
        .map_err(|error| format!("Couldn't create {}: {error}", folder.display()))?;
    Ok(folder)
}

fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// The timer's own heartbeat. Drawing, hiding or minimizing the window doesn't affect it.
fn keep_time(app: AppHandle) {
    thread::spawn(move || {
        loop {
            thread::sleep(Duration::from_millis(500));
            let backend = app.state::<Backend>();
            let news = backend.with(|desk| {
                let event = desk.tick();
                let view = desk.session.as_ref().map(aeroflow_core::Session::view);
                Ok(event.map(|event| (event, view, desk.preferences().notifications)))
            });
            let Ok(Some((event, view, may_notify))) = news else {
                continue;
            };
            let _ = app.emit("session", view);
            if matches!(event, desk::Event::Boarded(_) | desk::Event::Missed(_)) {
                let _ = app.emit("departures", ());
            }
            if let desk::Event::Landed(done) = &event {
                let _ = app.emit("landed", done);
            }
            if may_notify && let Some((title, body)) = desk::words_for(&event) {
                let shown = app.notification().builder().title(title).body(body).show();
                if let Err(error) = shown {
                    log::warn!("a notification couldn't be shown: {error}");
                }
            }
        }
    });
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open AeroFlow", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("AeroFlow")
        .menu(&Menu::with_items(app, &[&open, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

fn main() {
    let mut builder = tauri::Builder::default();
    if test_folder().is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)));
    }
    for (scheme, owner) in [
        ("google", keys::Owner::Google),
        ("ion", keys::Owner::Cesium),
    ] {
        builder = builder.register_asynchronous_uri_scheme_protocol(
            scheme,
            move |_, request, responder| {
                tauri::async_runtime::spawn(async move {
                    responder.respond(keys::pass_on(owner, request).await);
                });
            },
        );
    }
    let app = builder
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .max_file_size(1_000_000)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                // The interface shows the window once there is something to see.
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .with_filename(if test_folder().is_some() {
                    "window-test.json"
                } else {
                    "window.json"
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            commands::boot,
            commands::preferences_save,
            commands::preferences_export,
            commands::preferences_import,
            commands::session_start,
            commands::session_pause,
            commands::session_resume,
            commands::session_restart,
            commands::session_end,
            commands::summary,
            commands::log_all,
            commands::log_delete,
            commands::log_export,
            commands::departures,
            commands::departure_save,
            commands::departure_delete,
            commands::panel_show,
            commands::main_show,
            commands::note,
            commands::open_data_folder,
            keys::keys,
            keys::key_set,
            radar::radar_around,
            radar::radar_find,
            radar::radar_route,
        ])
        .setup(|app| {
            let handle = app.handle();
            let desk =
                data_folder(handle).and_then(|folder| Desk::open(&folder.join("aeroflow.db")));
            if let Err(error) = &desk {
                log::error!("AeroFlow's data couldn't be opened: {error}");
            }
            app.manage(Backend(Mutex::new(desk)));
            tray(handle)?;
            if let Ok(name) = handle
                .state::<Backend>()
                .with(|desk| Ok(desk.preferences().icon))
            {
                icon::wear(handle, &name, false);
            }
            // On a small screen the usual size would reach beyond its edges.
            if let Some(window) = handle.get_webview_window("main")
                && let (Ok(size), Ok(Some(screen))) =
                    (window.outer_size(), window.current_monitor())
                && (size.width > screen.size().width || size.height > screen.size().height)
            {
                let _ = window.maximize();
            }
            keep_time(handle.clone());
            // If the interface never gets that far, an empty window still beats none at all.
            let late = handle.clone();
            thread::spawn(move || {
                thread::sleep(Duration::from_secs(5));
                if let Some(window) = late.get_webview_window("main")
                    && !window.is_visible().unwrap_or(true)
                {
                    let _ = window.show();
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                let stay = window
                    .state::<Backend>()
                    .with(|desk| Ok(desk.is_running() && desk.preferences().keep_in_tray));
                if stay == Ok(true) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("AeroFlow couldn't start");
    app.run(|app, event| {
        if let RunEvent::Exit = event {
            let _ = app.state::<Backend>().with(|desk| {
                desk.leave();
                Ok(())
            });
        }
    });
}
