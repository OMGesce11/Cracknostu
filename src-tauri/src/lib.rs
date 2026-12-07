// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
use tauri::Manager;

#[tauri::command]
fn greet(name: &str) -> String {
  format!("Merhaba, {}! Cracknostu’ya hoş geldin.", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_opener::init())
    .invoke_handler(tauri::generate_handler![greet])
    .setup(|app| {
      // pencere başlığı ve log
      if let Some(window) = app.get_webview_window("main") {
        let _ = window.set_title("Cracknostu");
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("Tauri uygulaması çalıştırılırken hata");
}
