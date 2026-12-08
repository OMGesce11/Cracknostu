//! Uygulama genelinde paylaşılan durum.
//!
//! Birden çok pencere olduğunda her pencerenin kendi sekmeleri, kendi alt
//! webview'leri ve kendi başlangıç adresi olur. Bu modül bu eşlemeleri tutar:
//! arayüz penceresi etiketi → veri.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

#[derive(Default)]
pub struct AppState {
    /// Arayüz penceresi → o pencerede açık sekme adresleri (birleştirme için).
    tabs: Mutex<HashMap<String, Vec<String>>>,
    /// Ayrı pencere etiketi → açılışta yüklenecek adres.
    boot: Mutex<HashMap<String, String>>,
    /// Arayüz penceresi → sahip olduğu alt webview etiketleri.
    webviews: Mutex<HashMap<String, Vec<String>>>,
    /// Yeni pencerelere verilecek sıra numarası.
    counter: Mutex<u32>,
    /// Gizli (private) pencereler: geçmişe yazılmaz, kapanırken veri silinir.
    private: Mutex<HashSet<String>>,
    /// Uyutulan sekmelerin kaydırma konumu (etiket → dikey piksel).
    ///
    /// Sekme uykuya alınırken sayfa kapatıldığı için kaydırma konumu burada
    /// tutulur; webview yeniden oluşturulduğunda sayfa aynı yerden açılır.
    sleep_offsets: Mutex<HashMap<String, f64>>,
}

impl AppState {
    pub fn set_tabs(&self, window: &str, urls: Vec<String>) {
        if let Ok(mut map) = self.tabs.lock() {
            map.insert(window.to_string(), urls);
        }
    }

    pub fn tabs_of(&self, window: &str) -> Vec<String> {
        self.tabs
            .lock()
            .ok()
            .and_then(|map| map.get(window).cloned())
            .unwrap_or_default()
    }

    /// Pencereyi gizli olarak işaretler.
    pub fn mark_private(&self, window: &str) {
        if let Ok(mut set) = self.private.lock() {
            set.insert(window.to_string());
        }
    }

    /// Pencere gizli mi?
    pub fn is_private(&self, window: &str) -> bool {
        self.private
            .lock()
            .map(|set| set.contains(window))
            .unwrap_or(false)
    }

    pub fn forget_window(&self, window: &str) {
        if let Ok(mut set) = self.private.lock() {
            set.remove(window);
        }
        if let Ok(mut map) = self.tabs.lock() {
            map.remove(window);
        }
        if let Ok(mut map) = self.webviews.lock() {
            map.remove(window);
        }
    }

    pub fn set_boot(&self, window: &str, url: String) {
        if let Ok(mut map) = self.boot.lock() {
            map.insert(window.to_string(), url);
        }
    }

    pub fn boot_of(&self, window: &str) -> Option<String> {
        self.boot.lock().ok().and_then(|map| map.get(window).cloned())
    }

    /// Yeni pencere etiketi üretir (`w1`, `w2`, …).
    pub fn next_window_label(&self) -> String {
        let mut guard = match self.counter.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        *guard += 1;
        format!("w{}", *guard)
    }

    pub fn owned_webviews(&self, window: &str) -> Vec<String> {
        self.webviews
            .lock()
            .ok()
            .and_then(|map| map.get(window).cloned())
            .unwrap_or_default()
    }

    pub fn set_owned_webviews(&self, window: &str, labels: Vec<String>) {
        if let Ok(mut map) = self.webviews.lock() {
            map.insert(window.to_string(), labels);
        }
    }

    /// Uykuya alınan sekmenin kaydırma konumunu saklar.
    pub fn set_sleep_offset(&self, label: &str, offset: f64) {
        if let Ok(mut map) = self.sleep_offsets.lock() {
            map.insert(label.to_string(), offset);
        }
    }

    /// Saklanan kaydırma konumunu **bir kez** döndürür (geri yükleme sonrası silinir).
    pub fn take_sleep_offset(&self, label: &str) -> Option<f64> {
        self.sleep_offsets.lock().ok()?.remove(label)
    }

    /// Sekme kalıcı olarak kapanırken uyku kaydı da silinir.
    pub fn forget_sleep_offset(&self, label: &str) {
        if let Ok(mut map) = self.sleep_offsets.lock() {
            map.remove(label);
        }
    }

    pub fn remove_owned_webview(&self, window: &str, label: &str) {
        if let Ok(mut map) = self.webviews.lock() {
            if let Some(list) = map.get_mut(window) {
                list.retain(|item| item != label);
            }
        }
    }
}
