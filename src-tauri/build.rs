fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "boot",
            "preferences_save",
            "preferences_export",
            "preferences_import",
            "session_start",
            "session_pause",
            "session_resume",
            "session_restart",
            "session_end",
            "summary",
            "log_page",
            "open_data_folder",
            "keys",
            "key_set",
            "radar_around",
            "radar_find",
            "radar_route",
        ]),
    ))
    .expect("the Tauri build step failed");
}
