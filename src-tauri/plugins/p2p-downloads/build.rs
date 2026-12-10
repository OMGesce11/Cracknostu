fn main() {
    // JS'ye plugin komutu açılmaz; yalnız p2p_download_* Rust guard'ı çağırır.
    tauri_plugin::Builder::new(&[]).android_path("android").build();
}
