import { useState } from "react";
import { Search, Compass, Github, Youtube, ShoppingBag, Newspaper } from "lucide-react";
import { useClock } from "../hooks/useClock";
import { useTabs } from "../store/tabs";

const shortcuts = [
  { label: "YouTube", href: "https://youtube.com", icon: Youtube, color: "bg-red-500" },
  { label: "GitHub", href: "https://github.com", icon: Github, color: "bg-slate-900" },
  { label: "Haber", href: "https://news.google.com", icon: Newspaper, color: "bg-emerald-600" },
  { label: "Alışveriş", href: "https://www.trendyol.com", icon: ShoppingBag, color: "bg-orange-500" },
  { label: "Keşfet", href: "https://www.google.com", icon: Compass, color: "bg-blue-600" },
];

export function HomePage() {
  const now = useClock();
  const { navigate } = useTabs();
  const [q, setQ] = useState("");

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    navigate(q);
  };

  const timeStr = now.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const dateStr = now.toLocaleDateString("tr-TR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="flex-1 flex flex-col items-center justify-start px-6 py-10 overflow-auto">
      <div className="w-full max-w-[720px] flex flex-col items-center gap-8 mt-6">
        {/* Logo */}
        <div className="flex flex-col items-center gap-3">
          <img
            src="/logo.png"
            alt="Cracknostu"
            className="w-[96px] h-[96px] object-contain drop-shadow-sm rounded-2xl"
            draggable={false}
          />
          <h1 className="text-[28px] font-bold tracking-tight text-crack-text">Cracknostu</h1>
          <p className="text-[13px] text-crack-muted">Ferah. Hızlı. Korsan ruhlu.</p>
        </div>

        {/* Clock */}
        <div className="flex flex-col items-center gap-1 bg-crack-card border border-crack-border rounded-2xl px-8 py-4 shadow-card">
          <div className="text-[40px] font-semibold tracking-tight leading-none text-crack-text tabular-nums">
            {timeStr}
          </div>
          <div className="text-[12px] text-crack-muted capitalize">{dateStr}</div>
        </div>

        {/* Smart search bar */}
        <form onSubmit={onSearch} className="w-full">
          <div className="flex items-center gap-3 bg-crack-card border border-crack-border rounded-full px-4 py-3 shadow-card focus-within:ring-2 focus-within:ring-crack-accent/15 focus-within:border-crack-accent transition-all">
            <Search className="w-5 h-5 text-crack-muted shrink-0" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ara veya URL yaz — Google ve web’de ara"
              className="flex-1 bg-transparent outline-none text-[14px] placeholder:text-crack-muted text-crack-text"
            />
            <button
              type="submit"
              className="shrink-0 px-5 py-2 rounded-full bg-crack-accent text-white text-[13px] font-semibold hover:bg-blue-700 active:bg-blue-800 transition-colors"
            >
              Ara
            </button>
          </div>
          <p className="text-center text-[11px] text-crack-muted mt-2">
            Örn: <button type="button" onClick={() => setQ("hava durumu")} className="underline hover:text-crack-text">hava durumu</button> ·{" "}
            <button type="button" onClick={() => setQ("youtube.com")} className="underline hover:text-crack-text">youtube.com</button> ·{" "}
            <button type="button" onClick={() => setQ("github.com")} className="underline hover:text-crack-text">github.com</button>
          </p>
        </form>

        {/* Shortcuts 4-5 icons */}
        <div className="w-full grid grid-cols-5 gap-3">
          {shortcuts.map((s) => (
            <button
              key={s.label}
              onClick={() => navigate(s.href)}
              className="group flex flex-col items-center gap-2 bg-crack-card border border-crack-border rounded-2xl py-5 px-3 shadow-card hover:shadow-floating hover:border-crack-accent/30 hover:-translate-y-0.5 transition-all"
            >
              <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-sm ${s.color}`}>
                <s.icon className="w-5 h-5" />
              </span>
              <span className="text-[12px] font-medium text-crack-text group-hover:text-crack-accent transition-colors">
                {s.label}
              </span>
            </button>
          ))}
        </div>

        <p className="text-[11px] text-crack-muted/70 text-center">
          Tauri v2 · React + TypeScript · URL çubuğu akıllı: nokta içeren giriş URL’e, diğerleri Google aramasına gider.
        </p>
      </div>
    </div>
  );
}
