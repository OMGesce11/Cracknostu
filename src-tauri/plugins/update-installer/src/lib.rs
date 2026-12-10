//! Android APK açıcı: sadece uygulamanın özel güncelleme önbelleği paylaşılır.
use tauri::{plugin::{Builder, TauriPlugin}, Runtime};

#[cfg(target_os = "android")]
struct Installer<R: Runtime>(tauri::plugin::PluginHandle<R>);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("update-installer")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                let handle = _api.register_android_plugin("app.cracknostu.updater", "UpdateInstallerPlugin")?;
                _app.manage(Installer(handle));
            }
            Ok(())
        })
        .build()
}

#[cfg(target_os = "android")]
pub fn open_apk<R: Runtime>(app: &tauri::AppHandle<R>, path: &std::path::Path) -> Result<String, String> {
    use tauri::Manager;
    let result: serde_json::Value = app.state::<Installer<R>>().0
        .run_mobile_plugin("openApk", serde_json::json!({ "path": path.to_string_lossy() }))
        .map_err(|e| e.to_string())?;
    result.get("status").and_then(serde_json::Value::as_str).map(str::to_string)
        .ok_or_else(|| "Android yükleyicisi yanıt vermedi".to_string())
}
