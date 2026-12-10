//! Sadece P2P dosyaları için Android MediaStore/Downloads yazıcısı.
use tauri::{plugin::{Builder, TauriPlugin}, Runtime};

#[cfg(target_os = "android")]
struct Downloads<R: Runtime>(tauri::plugin::PluginHandle<R>);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("p2p-downloads")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                let handle = _api.register_android_plugin("app.cracknostu.p2p", "P2PDownloadsPlugin")?;
                _app.manage(Downloads(handle));
            }
            Ok(())
        })
        .build()
}

#[cfg(target_os = "android")]
pub fn call<R: Runtime>(app: &tauri::AppHandle<R>, command: &str, args: serde_json::Value) -> Result<serde_json::Value, String> {
    use tauri::Manager;
    app.state::<Downloads<R>>().0.run_mobile_plugin(command, args).map_err(|e| e.to_string())
}
