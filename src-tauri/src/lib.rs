mod browser;
mod jsbridge;
mod shield;
mod vault;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Çevrimdışı kasa sayfaları `vault://localhost/<id>/…` adresinden sunulur.
        .register_uri_scheme_protocol(vault::SCHEME, |context, request| {
            vault::serve(context, request)
        })
        .invoke_handler(tauri::generate_handler![
            browser::tab_sync,
            browser::tab_close,
            browser::tab_reload,
            browser::tabs_close_all,
            vault::vault_save,
            vault::vault_list,
            vault::vault_delete,
            vault::vault_page_url,
            shield::shield_status,
            shield::shield_toggle,
        ])
        .run(tauri::generate_context!())
        .expect("Cracknostu başlatılamadı");
}
