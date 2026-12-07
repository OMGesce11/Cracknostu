use url::Url;

/// Remove common tracking parameters without changing other query parameters or fragments.
#[tauri::command]
fn clean_url(input: &str) -> Result<String, String> {
    let mut url = Url::parse(input).map_err(|e| e.to_string())?;
    if !matches!(url.scheme(), "http" | "https") { return Err("Yalnızca HTTP ve HTTPS bağlantıları desteklenir".into()); }
    let pairs: Vec<(String, String)> = url.query_pairs().filter(|(key, _)| {
        let key = key.to_ascii_lowercase();
        !key.starts_with("utm_") && !matches!(key.as_str(), "fbclid" | "gclid" | "ref")
    }).map(|(k,v)| (k.into_owned(),v.into_owned())).collect();
    url.set_query(None);
    if !pairs.is_empty() { url.query_pairs_mut().extend_pairs(pairs); }
    Ok(url.into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() { tauri::Builder::default().invoke_handler(tauri::generate_handler![clean_url]).run(tauri::generate_context!()).expect("Cracknostu başlatılamadı"); }

#[cfg(test)]
mod tests { use super::*; #[test] fn strips_tracking_and_keeps_fragment() { assert_eq!(clean_url("https://example.com/?utm_source=x&ok=1&fbclid=y#part").unwrap(), "https://example.com/?ok=1#part"); } }
