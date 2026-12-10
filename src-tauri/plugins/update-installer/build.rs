fn main() {
    // JS'ye genel dosya açma komutu verilmez; yalnız Rust doğrulayıcısı çağırır.
    tauri_plugin::Builder::new(&[]).android_path("android").build();
}
