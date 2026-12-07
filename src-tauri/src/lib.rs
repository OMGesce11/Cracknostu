mod browser;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            browser::tab_sync,
            browser::tab_close,
            browser::tab_reload,
            browser::tabs_close_all,
        ])
        .run(tauri::generate_context!())
        .expect("Cracknostu başlatılamadı");
}
