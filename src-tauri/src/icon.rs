//! The app icons to choose from. `tools/icons` draws them, and `src/theme/icons.ts` names them.

use tauri::{AppHandle, Manager, image::Image};

macro_rules! icons {
    ($($name:literal),* $(,)?) => {
        const ICONS: &[(&str, &[u8])] =
            &[$(($name, include_bytes!(concat!("../icons/choices/", $name, ".ico")))),*];
    };
}
icons![
    "window",
    "glass",
    "onyx",
    "dots",
    "paper",
    "blueprint",
    "duck",
    "rocket",
    "balloon",
    "crayon",
    "chrome",
    "sticker",
    "holo",
    "pixel",
    "plane",
    "tail",
    "suitcase",
    "ticket",
    "radar",
    "horizon",
    "titanium",
    "compass",
    "globe",
    "poster",
];
pub const USUAL: &str = "window";

/// Shows an icon on the window, the taskbar and in the tray. An unknown name changes nothing.
/// macOS takes the icon of a running app from its file, so there it only changes inside AeroFlow.
pub fn show(app: &AppHandle, name: &str) {
    let Some((_, ico)) = ICONS.iter().find(|(known, _)| *known == name) else {
        return;
    };
    let Ok(image) = Image::from_bytes(ico) else {
        return;
    };
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_icon(image.clone());
    }
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_icon(Some(image));
    }
}

/// Gives the shortcuts the same icon, which is where the taskbar, Start and Search take it from.
/// Writes to disk, so not for the main thread.
#[cfg(windows)]
pub fn show_on_shortcuts(app: &AppHandle, name: &str) {
    let Some((name, ico)) = ICONS.iter().find(|(known, _)| *known == name) else {
        return;
    };
    let Ok(folder) = app
        .path()
        .app_local_data_dir()
        .map(|data| data.join("icons"))
    else {
        return;
    };
    // A shortcut points to a file. Each icon has its own, because Windows remembers pictures by path.
    let file = folder.join(format!("{name}.ico"));
    let kept = std::fs::read(&file).is_ok_and(|known| known == *ico)
        || (std::fs::create_dir_all(&folder).is_ok() && std::fs::write(&file, ico).is_ok());
    if kept && crate::shortcuts::set_icon(&file) > 0 {
        // The taskbar only looks again when it makes a new button.
        if let Some(window) = app.get_webview_window("main")
            && window.is_visible().unwrap_or(false)
        {
            let _ = window.set_skip_taskbar(true);
            let _ = window.set_skip_taskbar(false);
            show(app, name);
        }
    }
}

/// Everywhere, now. `chosen` is false at the start, when the usual icon is already there.
pub fn wear(app: &AppHandle, name: &str, chosen: bool) {
    if !chosen && name == USUAL {
        return;
    }
    show(app, name);
    #[cfg(windows)]
    if crate::test_folder().is_none() {
        let (app, name) = (app.clone(), name.to_owned());
        std::thread::spawn(move || show_on_shortcuts(&app, &name));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_icon_can_be_read() {
        for (name, ico) in ICONS {
            assert!(Image::from_bytes(ico).is_ok(), "{name}");
        }
        assert!(ICONS.iter().any(|(name, _)| *name == USUAL));
    }
}
