import { Settings, Shield, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useState } from "react";

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  return (
    <>
      <aside
        className={`flex flex-col shrink-0 bg-crack-card border-r border-crack-border transition-all duration-300 ease-in-out ${
          collapsed ? "w-[56px]" : "w-[220px]"
        }`}
      >
        {/* Header / collapse toggle */}
        <div className="h-12 flex items-center justify-between px-3 border-b border-crack-border/60">
          {!collapsed && (
            <div className="flex items-center gap-2">
              <img src="/logo.png" alt="Cracknostu" className="w-7 h-7 object-contain" />
              <span className="font-semibold text-[13px] tracking-tight text-crack-text">
                Cracknostu
              </span>
            </div>
          )}
          <button
            onClick={() => setCollapsed((v) => !v)}
            className="no-drag p-1.5 rounded-lg hover:bg-black/5 text-crack-muted hover:text-crack-text transition-colors"
            aria-label={collapsed ? "Kenar çubuğunu aç" : "Kenar çubuğunu kapat"}
            title={collapsed ? "Genişlet" : "Daralt"}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        {/* Middle spacer - intentionally empty, no login boxes */}
        <div className="flex-1 flex flex-col p-2 gap-1 overflow-hidden">
          {collapsed ? (
            <div className="flex justify-center mt-2">
              <img src="/logo.png" alt="logo" className="w-8 h-8 object-contain opacity-90" />
            </div>
          ) : (
            <div className="px-3 py-3">
              <p className="text-[11px] font-medium tracking-widest uppercase text-crack-muted/80">
                Hızlı Erişim
              </p>
              <p className="text-[12px] leading-5 text-crack-muted mt-2">
                Sade ve ferah bir tarayıcı deneyimi. Sekmeler yukarıda, içerik ortada.
              </p>
            </div>
          )}
        </div>

        {/* Footer: only Settings + Privacy icons */}
        <div className="border-t border-crack-border/60 p-2 flex items-center gap-1">
          <button
            onClick={() => setShowSettings(true)}
            className="no-drag flex-1 flex items-center justify-center gap-2 p-2 rounded-xl hover:bg-crack-bg text-crack-muted hover:text-crack-text transition-colors"
            title="Ayarlar"
          >
            <Settings className="w-[18px] h-[18px]" />
            {!collapsed && <span className="text-[13px] font-medium">Ayarlar</span>}
          </button>
          <button
            onClick={() => setShowPrivacy(true)}
            className="no-drag flex items-center justify-center p-2 rounded-xl hover:bg-crack-bg text-crack-muted hover:text-crack-text transition-colors"
            title="Gizlilik"
          >
            <Shield className="w-[18px] h-[18px]" />
          </button>
        </div>
      </aside>

      {/* Settings dialog */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setShowSettings(false)} />
          <div className="relative bg-crack-card rounded-2xl shadow-floating border border-crack-border w-[420px] max-w-[92vw] p-6">
            <h3 className="text-[16px] font-semibold text-crack-text">Ayarlar</h3>
            <p className="text-[13px] text-crack-muted mt-2 leading-6">
              Cracknostu varsayılan olarak gizliliğe önem verir. Çerezler ve geçmiş cihazınızda kalır.
              İleride burada tema, arama motoru ve başlangıç sayfası seçenekleri olacak.
            </p>
            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setShowSettings(false)}
                className="px-4 py-2 rounded-xl bg-crack-accent text-white text-[13px] font-medium hover:bg-blue-700 transition-colors"
              >
                Kapat
              </button>
            </div>
          </div>
        </div>
      )}

      {showPrivacy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setShowPrivacy(false)} />
          <div className="relative bg-crack-card rounded-2xl shadow-floating border border-crack-border w-[420px] max-w-[92vw] p-6">
            <h3 className="text-[16px] font-semibold text-crack-text flex items-center gap-2">
              <Shield className="w-5 h-5 text-crack-accent" /> Gizlilik
            </h3>
            <p className="text-[13px] text-crack-muted mt-2 leading-6">
              Cracknostu hesabı istemez, oturum açma kutusu göstermez. Aramalarınız ve sekmeleriniz yerel
              kalır. Takip çerezleri engellenmeye uygun altyapı için Tauri v2 gizli mod pencereleri ile
              genişletilebilir.
            </p>
            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setShowPrivacy(false)}
                className="px-4 py-2 rounded-xl bg-crack-accent text-white text-[13px] font-medium hover:bg-blue-700 transition-colors"
              >
                Anladım
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
