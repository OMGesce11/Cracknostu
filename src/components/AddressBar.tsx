import { ArrowLeft, ArrowRight, RotateCw, Search, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { useTabs } from "../store/tabs";

export function AddressBar() {
  const { activeTab, navigate, goBack, goForward, reload } = useTabs();
  const [value, setValue] = useState("");

  useEffect(() => {
    setValue(activeTab.url);
  }, [activeTab.url, activeTab.id]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(value);
  };

  const isSecure = activeTab.url.startsWith("https://");

  return (
    <div className="h-12 flex items-center gap-2 px-3 bg-crack-card border-b border-crack-border shrink-0">
      {/* Nav controls */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={goBack}
          disabled={!activeTab.canGoBack}
          className="no-drag p-2 rounded-full hover:bg-crack-bg disabled:opacity-30 disabled:cursor-not-allowed text-crack-text transition-colors"
          title="Geri"
          aria-label="Geri"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          onClick={goForward}
          disabled={!activeTab.canGoForward}
          className="no-drag p-2 rounded-full hover:bg-crack-bg disabled:opacity-30 disabled:cursor-not-allowed text-crack-text transition-colors"
          title="İleri"
          aria-label="İleri"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
        <button
          onClick={reload}
          className="no-drag p-2 rounded-full hover:bg-crack-bg text-crack-text transition-colors"
          title="Yenile"
          aria-label="Yenile"
        >
          <RotateCw className="w-4 h-4" />
        </button>
      </div>

      {/* Address / search field */}
      <form onSubmit={onSubmit} className="flex-1 flex items-center gap-2 min-w-0">
        <div className="flex-1 flex items-center gap-2 bg-crack-bg border border-crack-border rounded-full px-3 py-1.5 focus-within:ring-2 focus-within:ring-crack-accent/20 focus-within:border-crack-accent transition-all min-w-0">
          <div className="shrink-0 text-crack-muted">
            {activeTab.url ? (
              isSecure ? <Lock className="w-4 h-4 text-emerald-600" /> : <Search className="w-4 h-4" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </div>
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Ara veya URL gir — akıllı arama Google’a yönlenir"
            className="flex-1 bg-transparent outline-none text-[13px] placeholder:text-crack-muted/70 text-crack-text min-w-0"
            spellCheck={false}
          />
          {value && (
            <button
              type="button"
              onClick={() => setValue("")}
              className="shrink-0 text-[11px] px-2 py-1 rounded-full bg-white border border-crack-border hover:bg-crack-card text-crack-muted"
            >
              Temizle
            </button>
          )}
        </div>
        <button
          type="submit"
          className="no-drag shrink-0 px-4 py-2 rounded-full bg-crack-accent text-white text-[13px] font-medium hover:bg-blue-700 active:bg-blue-800 transition-colors"
        >
          Git
        </button>
      </form>
    </div>
  );
}
