import { Globe2, Hand, ImagePlus, MousePointer2, Palette, RotateCcw, Shapes, SlidersHorizontal, Sparkles, Type, Upload, Wallpaper } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  ADVANCED_SPECS,
  APPEARANCE_OPTION_COUNT,
  APPEARANCE_TABS,
  APPEARANCE_TAB_COUNTS,
  BACKGROUND_GRADIENTS,
  CURSOR_CATEGORIES,
  CURSOR_OPTIONS,
  DEFAULT_APPEARANCE,
  FONT_OPTIONS,
  PAGE_TRANSITIONS,
  PATTERN_OPTIONS,
  RANGES,
  TEXTURE_OPTIONS,
  cursorCss,
  THEME_PACKS,
  packColors,
  type AdvancedSpec,
  type AppearanceSettings,
  type AppearanceTabId,
  type CursorOption,
  type FontId,
} from "../lib/appearance";
import {
  applyPageCursor,
  lastCursorDownload,
  onCursorDownload,
  openCursorStore,
  type CursorDownload,
} from "../lib/bridge";
import { cn } from "../lib/utils";
import { Segmented } from "./Segmented";
import { CursorStorePanel } from "./CursorStorePanel";

type AppearanceStudioProps = {
  appearance: AppearanceSettings;
  onChange: (patch: Partial<AppearanceSettings>) => void;
  onReset: () => void;
};

/**
 * "Görünüm" panelinin kişiselleştirme merkezi.
 *
 * **157 seçenek** dört sekmeye ayrılır (`APPEARANCE_TABS`):
 *
 *  1. **Hazır Temalar** — 26 tema paketi + 10 renk,
 *  2. **Tipografi ve Yazı Düzeni** — 20 font ailesi + aralık/kalınlık/gölge,
 *  3. **Arka Plan ve Doku** — video, degrade, desen, doku ve filtreler,
 *  4. **Arayüz, İmleç ve Animasyon** — sekme konumu, sayfa geçişleri, imleç,
 *     yuvarlaklık, kenarlık, özel CSS.
 *
 * Her değişiklik **anında** uygulanır (`applyAppearance` CSS değişkenlerini ve
 * ek stil sayfasını yazar). Kalıcılık `preferences.appearance` üzerinden
 * `localStorage`dadır; kaydet düğmesi yoktur.
 */
export function AppearanceStudio({ appearance, onChange, onReset }: AppearanceStudioProps) {
  const [tab, setTab] = useState<AppearanceTabId>("themes");
  const [cursorCategory, setCursorCategory] = useState("Tümü");
  const [cursorNotice, setCursorNotice] = useState<string | null>(null);
  const [downloadedCursor, setDownloadedCursor] = useState<CursorDownload | null>(null);

  // Ana süreçte biten imleç indirmesi arayüze düşer; kullanıcı tek tıkla uygular.
  useEffect(() => onCursorDownload((item) => setDownloadedCursor(item)), []);

  /**
   * İmleci hem arayüze (onChange → normalize + CSS) hem açık web sayfalarına
   * uygular. `cursorCss` "auto" ise sayfalardaki zorlama kaldırılır.
   */
  const applyCursorEverywhere = (patch: Partial<AppearanceSettings>) => {
    const clearsRoles = "cursorStyle" in patch || "cursorFile" in patch || "cursorUrl" in patch;
    const updated = clearsRoles ? { ...patch, cursorRoles: {}, cursorAnimations: {} } : patch;
    const next = { ...appearance, ...updated };
    onChange(updated);
    const css = cursorCss(next);
    void applyPageCursor(css === "auto" ? null : css, next.cursorRoles, next.cursorAnimations).catch(() => {
      /* web sekmesi yoksa veya masaüstü değilse sessizce geç */
    });
  };

  const pickCursor = (option: CursorOption) => {
    setCursorNotice(null);
    // Galeri seçimi özel adresi de devre dışı bırakır; aksi hâlde eski URL
    // `cursorCss` içinde galeri imlecini gölgelerdi.
    applyCursorEverywhere({ cursorStyle: option.id, cursorFile: "", cursorName: "", cursorUrl: "" });
  };

  const chooseFile = async (file: File | null) => {
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!["cur", "png", "svg", "gif"].includes(extension)) {
      setCursorNotice("Yalnızca .cur, .png, .svg ve .gif dosyaları yüklenebilir.");
      return;
    }
    if (file.size > 600_000) {
      setCursorNotice("İmleç dosyası çok büyük (en fazla 600 KB).");
      return;
    }
    try {
      const dataUrl = await readAsDataUrl(file);
      const mime = extension === "svg" ? "image/svg+xml" : extension === "cur" ? "image/x-icon" : `image/${extension}`;
      const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
      applyCursorEverywhere({ cursorFile: `data:${mime};base64,${base64}`, cursorName: file.name });
      setCursorNotice(`“${file.name}” imleci arayüze ve web sayfalarına uygulandı.`);
    } catch {
      setCursorNotice("Dosya okunamadı; başka bir imleç deneyin.");
    }
  };

  const useDownloaded = async () => {
    const item = downloadedCursor ?? (await lastCursorDownload().catch(() => null));
    if (!item) {
      setCursorNotice("Henüz indirilmiş bir imleç yok. “Ücretsiz İmleç Keşfet” ile başlayın.");
      return;
    }
    applyCursorEverywhere({ cursorFile: item.dataUrl, cursorName: item.name });
    setCursorNotice(`“${item.name}” indirilen imleç olarak uygulandı.`);
  };

  const exploreCursors = async (url = "https://www.cursors-4u.com/") => {
    const opened = await openCursorStore(url).catch(() => null);
    setCursorNotice(
      opened
        ? "İmleç galerisi yeni sekmede açıldı. Bir imleç indirin; burada “İndirileni uygula” düğmesi belirecek."
        : "İmleç galerisi açılamadı; adresi adres çubuğuna yazabilirsiniz.",
    );
  };

  const clearCustomCursor = () => {
    setCursorNotice(null);
    applyCursorEverywhere({ cursorFile: "", cursorName: "" });
  };

  const shownCursors = CURSOR_OPTIONS.filter(
    (item) => cursorCategory === "Tümü" || item.category === cursorCategory,
  );

  return (
    <div className="flex flex-col gap-3" data-appearance-studio>
      {/* Başlık + sayaç + sıfırlama */}
      <div className="flex items-center gap-2">
        <Palette size={13} strokeWidth={1.5} className="text-inkmuted" />
        <h3 className="text-[calc(11px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted">
          Kişiselleştirme
        </h3>
        <span
          data-option-count
          className="rounded-full bg-accent/12 px-1.5 py-px text-[calc(9.5px*var(--cn-text))] font-semibold text-accent"
        >
          {APPEARANCE_OPTION_COUNT} seçenek
        </span>
        <button
          type="button"
          onClick={onReset}
          className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted transition-colors hover:bg-ink/8 hover:text-ink"
        >
          <RotateCcw size={11} strokeWidth={1.5} />
          Varsayılana sıfırla
        </button>
      </div>

      {/* Sekmeler */}
      <div role="tablist" aria-label="Kişiselleştirme sekmeleri" className="grid grid-cols-2 gap-1">
        {APPEARANCE_TABS.map((item) => {
          const active = tab === item.id;
          const TabIcon = { themes: Palette, type: Type, background: Wallpaper, ui: SlidersHorizontal }[item.id];
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`cn-tab-${item.id}`}
              aria-selected={active}
              aria-controls={`cn-panel-${item.id}`}
              data-appearance-tab={item.id}
              onClick={() => setTab(item.id)}
              className={cn(
                "flex flex-col items-start gap-0.5 rounded-xl px-2 py-1.5 text-left transition-colors",
                active ? "bg-accent/15 ring-1 ring-accent/40" : "bg-ink/5 hover:bg-ink/10",
              )}
            >
              <span className="flex w-full items-center gap-1">
                <TabIcon size={12} strokeWidth={1.5} aria-hidden />
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate text-[calc(10.5px*var(--cn-text))] font-semibold",
                    active ? "text-accent" : "text-ink",
                  )}
                >
                  {item.label}
                </span>
                <span
                  data-tab-count={item.id}
                  className="shrink-0 rounded-full bg-panel/70 px-1 text-[calc(9px*var(--cn-text))] font-semibold tabular-nums text-inkmuted"
                >
                  {APPEARANCE_TAB_COUNTS[item.id]}
                </span>
              </span>
              <span className="truncate text-[calc(8.5px*var(--cn-text))] text-inkmuted/65">{item.hint}</span>
            </button>
          );
        })}
      </div>

      {/* 1) Hazır Temalar */}
      <Panel id="themes" active={tab === "themes"}>
        <SubTitle icon={Palette} text={`Hazır temalar (${THEME_PACKS.length})`} />
        <div className="grid grid-cols-2 gap-1.5" data-theme-packs>
          {THEME_PACKS.map((pack) => {
            const colors = packColors(pack);
            const active = appearance.themeId === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                aria-pressed={active}
                data-theme-pack={pack.id}
                onClick={() => onChange({ themeId: pack.id, ...colors })}
                className={cn(
                  "flex items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-colors",
                  active ? "bg-accent/15 ring-1 ring-accent/40" : "bg-ink/5 hover:bg-ink/10",
                )}
              >
                <span className="flex shrink-0 -space-x-1">
                  {[colors.colorWindow, colors.colorContent, colors.colorAccent].map((color) => (
                    <span
                      key={color}
                      className="h-3.5 w-3.5 rounded-full ring-1 ring-ink/15"
                      style={{ background: color }}
                    />
                  ))}
                </span>
                <span
                  className={cn(
                    "truncate text-[calc(11px*var(--cn-text))] font-medium",
                    active ? "text-accent" : "text-inkmuted",
                  )}
                >
                  {pack.label}
                </span>
              </button>
            );
          })}
        </div>

        <SubTitle icon={Sparkles} text="Renkler (10)" />
        <div className="grid grid-cols-3 gap-2" data-color-controls>
          <ColorField label="Pencere" value={appearance.colorWindow} onChange={(v) => onChange({ colorWindow: v })} />
          <ColorField label="İçerik" value={appearance.colorContent} onChange={(v) => onChange({ colorContent: v })} />
          <ColorField label="Aktif sekme" value={appearance.colorActiveTab} onChange={(v) => onChange({ colorActiveTab: v })} />
          <ColorField label="Pasif sekme" value={appearance.colorInactiveTab} onChange={(v) => onChange({ colorInactiveTab: v })} />
          <ColorField label="Adres çubuğu" value={appearance.colorAddressBar} onChange={(v) => onChange({ colorAddressBar: v })} />
          <ColorField label="Metin" value={appearance.colorText} onChange={(v) => onChange({ colorText: v })} />
          <ColorField label="İkincil metin" value={appearance.colorTextMuted} onChange={(v) => onChange({ colorTextMuted: v })} />
          <ColorField label="Vurgu" value={appearance.colorAccent} onChange={(v) => onChange({ colorAccent: v })} />
          <ColorField label="Kenarlık" value={appearance.colorBorder} onChange={(v) => onChange({ colorBorder: v })} />
          <ColorField label="Kaydırma" value={appearance.colorScrollbar} onChange={(v) => onChange({ colorScrollbar: v })} />
        </div>
      </Panel>

      {/* 2) Tipografi */}
      <Panel id="type" active={tab === "type"}>
        <SubTitle icon={Type} text={`Yazı tipi ailesi (${FONT_OPTIONS.length})`} />
        <div data-typography-controls className="flex flex-col gap-2.5">
          <Segmented
            options={FONT_OPTIONS.map((font) => ({ value: font.value, label: font.label }))}
            value={appearance.fontFamily}
            onChange={(value) => onChange({ fontFamily: value as FontId })}
            columns={2}
            label="Arayüz yazı tipi"
          />
          <Slider
            label="Yazı boyutu"
            value={appearance.fontSize}
            range={RANGES.fontSize}
            step={0.5}
            unit="px"
            decimals={1}
            onChange={(value) => onChange({ fontSize: value })}
          />
          <Slider
            label="Yazı kalınlığı"
            value={appearance.fontWeight}
            range={RANGES.fontWeight}
            step={100}
            onChange={(value) => onChange({ fontWeight: value })}
          />
          <Slider
            label="Harf aralığı"
            value={appearance.letterSpacing}
            range={RANGES.letterSpacing}
            step={0.005}
            unit="em"
            decimals={3}
            onChange={(value) => onChange({ letterSpacing: value })}
          />
          <Slider
            label="Satır yüksekliği"
            value={appearance.lineHeight}
            range={RANGES.lineHeight}
            step={0.05}
            decimals={2}
            onChange={(value) => onChange({ lineHeight: value })}
          />
          <Slider
            label="Başlık ölçeği"
            value={appearance.headingScale}
            range={RANGES.headingScale}
            step={0.05}
            decimals={2}
            onChange={(value) => onChange({ headingScale: value })}
          />
          <Slider
            label="İkon çizgisi"
            value={appearance.iconStroke}
            range={RANGES.iconStroke}
            step={0.25}
            unit="px"
            decimals={2}
            onChange={(value) => onChange({ iconStroke: value })}
          />
          <Row label="Adres hizası">
            <Segmented
              options={[
                { value: "left", label: "Sol" },
                { value: "center", label: "Orta" },
              ]}
              value={appearance.addressAlign}
              onChange={(value) => onChange({ addressAlign: value as AppearanceSettings["addressAlign"] })}
              label="Adres çubuğu yazı hizası"
            />
          </Row>
          <Row label="Harf dönüşümü">
            <Segmented
              options={[
                { value: "none", label: "Yok" },
                { value: "uppercase", label: "BÜYÜK" },
                { value: "lowercase", label: "küçük" },
              ]}
              value={appearance.textTransform}
              onChange={(value) => onChange({ textTransform: value as AppearanceSettings["textTransform"] })}
              label="Sekme etiketi harf dönüşümü"
            />
          </Row>
          <Row label="Metin gölgesi">
            <Segmented
              options={[
                { value: "none", label: "Yok" },
                { value: "soft", label: "Yumuşak" },
                { value: "glow", label: "Parlama" },
                { value: "hard", label: "Sert" },
              ]}
              value={appearance.textShadow}
              onChange={(value) => onChange({ textShadow: value as AppearanceSettings["textShadow"] })}
              label="Metin gölgesi biçimi"
            />
          </Row>
          <Slider
            label="Parlama şiddeti"
            value={appearance.glowStrength}
            range={RANGES.glowStrength}
            step={0.05}
            decimals={2}
            onChange={(value) => onChange({ glowStrength: value })}
          />
          <ColorField
            label="Parlama"
            value={appearance.glowColor}
            onChange={(value) => onChange({ glowColor: value })}
          />
        </div>
      </Panel>

      {/* 3) Arka Plan ve Doku */}
      <Panel id="background" active={tab === "background"}>
        <div data-background-controls className="flex flex-col gap-2.5">
          <Row label="Arka plan">
            <Segmented
              options={[
                { value: "gradient", label: "Degrade" },
                { value: "pattern", label: "Desen" },
                { value: "video", label: "Video" },
                { value: "solid", label: "Düz" },
              ]}
              value={appearance.backgroundKind}
              onChange={(value) => onChange({ backgroundKind: value as AppearanceSettings["backgroundKind"] })}
              columns={4}
              label="Arka plan türü"
            />
          </Row>

          <SubTitle icon={Wallpaper} text={`Hazır degradeler (${BACKGROUND_GRADIENTS.length})`} />
          <div className="grid grid-cols-3 gap-1.5" data-bg-gradients>
            {BACKGROUND_GRADIENTS.map((item) => {
              const active = appearance.backgroundGradient === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  data-bg-gradient={item.id}
                  onClick={() =>
                    onChange({ backgroundGradient: item.id, backgroundKind: "gradient" })
                  }
                  className={cn(
                    "flex flex-col gap-1 rounded-lg p-1 text-left transition-colors",
                    active ? "bg-accent/15 ring-1 ring-accent/40" : "bg-ink/5 hover:bg-ink/10",
                  )}
                  title={item.label}
                >
                  <span
                    className="h-6 w-full rounded-md ring-1 ring-ink/10"
                    style={{
                      background: `linear-gradient(${appearance.backgroundAngle}deg, ${item.stops[0]}, ${item.stops[1]}, ${item.stops[2]})`,
                    }}
                  />
                  <span className="truncate text-[calc(9.5px*var(--cn-text))] font-medium text-inkmuted">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          <Slider
            label="Degrade açısı"
            value={appearance.backgroundAngle}
            range={RANGES.backgroundAngle}
            step={5}
            unit="°"
            onChange={(value) => onChange({ backgroundAngle: value })}
          />

          <TextField
            label="Video adresi"
            value={appearance.backgroundVideo}
            placeholder=".mp4 veya .webm bağlantısı / kasa yolu"
            ariaLabel="Arka plan videosu adresi"
            onChange={(value) => onChange({ backgroundVideo: value })}
          />

          <Row label="Video yerleşimi">
            <Segmented
              options={[
                { value: "cover", label: "Kapla" },
                { value: "contain", label: "Sığdır" },
                { value: "tile", label: "Döşe" },
              ]}
              value={appearance.backgroundFit}
              onChange={(value) => onChange({ backgroundFit: value as AppearanceSettings["backgroundFit"] })}
              label="Arka plan video yerleşimi"
            />
          </Row>

          <SubTitle icon={Sparkles} text="Desen (6)" />
          <Segmented
            options={PATTERN_OPTIONS.map((item) => ({ value: item.id, label: item.label }))}
            value={appearance.backgroundPattern}
            onChange={(value) => onChange({ backgroundPattern: value as AppearanceSettings["backgroundPattern"] })}
            columns={3}
            label="Arka plan deseni"
          />
          <Slider
            label="Desen ölçeği"
            value={appearance.backgroundPatternScale}
            range={RANGES.backgroundPatternScale}
            step={1}
            unit="px"
            onChange={(value) => onChange({ backgroundPatternScale: value })}
          />
          <Slider
            label="Desen saydamlığı"
            value={appearance.backgroundPatternOpacity}
            range={RANGES.backgroundPatternOpacity}
            step={0.05}
            decimals={2}
            onChange={(value) => onChange({ backgroundPatternOpacity: value })}
          />
          <ColorField
            label="Desen"
            value={appearance.backgroundPatternColor}
            onChange={(value) => onChange({ backgroundPatternColor: value })}
          />

          <SubTitle icon={Wallpaper} text="Doku (6)" />
          <Segmented
            options={TEXTURE_OPTIONS.map((item) => ({ value: item.id, label: item.label }))}
            value={appearance.backgroundTexture}
            onChange={(value) => onChange({ backgroundTexture: value as AppearanceSettings["backgroundTexture"] })}
            columns={3}
            label="Arka plan dokusu"
          />
          <Slider
            label="Doku saydamlığı"
            value={appearance.backgroundTextureOpacity}
            range={RANGES.backgroundTextureOpacity}
            step={0.02}
            decimals={2}
            onChange={(value) => onChange({ backgroundTextureOpacity: value })}
          />
          <Slider
            label="Karartma"
            value={appearance.backgroundDim}
            range={RANGES.backgroundDim}
            step={0.05}
            decimals={2}
            onChange={(value) => onChange({ backgroundDim: value })}
          />
          <Slider
            label="Arka plan bulanıklığı"
            value={appearance.backgroundBlur}
            range={RANGES.backgroundBlur}
            step={1}
            unit="px"
            onChange={(value) => onChange({ backgroundBlur: value })}
          />
          <Slider
            label="Parlaklık"
            value={appearance.backgroundBrightness}
            range={RANGES.backgroundBrightness}
            step={2}
            unit="%"
            onChange={(value) => onChange({ backgroundBrightness: value })}
          />
          <Slider
            label="Doygunluk"
            value={appearance.backgroundSaturation}
            range={RANGES.backgroundSaturation}
            step={2}
            unit="%"
            onChange={(value) => onChange({ backgroundSaturation: value })}
          />

          <SubTitle icon={ImagePlus} text="Kabuk arka planı (kenar çubuğu + sekme çubuğu)" />
          <p className="text-[calc(10px*var(--cn-text))] leading-snug text-inkmuted/70">
            Kendi fotoğrafınızı veya GIF'inizi kenar çubuğunun ya da sekme çubuğunun arkasına
            koyun. Sekme çubuğu yatay olduğu için <span className="font-medium">Kapla</span> kipi
            taşmayı kırpar; <span className="font-medium">Döşe</span> kipi bandı tekrar eder.
          </p>
          <div data-advanced-options="background" className="grid grid-cols-1 gap-1.5">
            {advancedIds("background").map(([id, spec]) => (
              <AdvancedOption
                key={id}
                id={id}
                spec={spec}
                value={(appearance as unknown as Record<string, unknown>)[id]}
                onChange={(value) => onChange({ [id]: value } as Partial<AppearanceSettings>)}
              />
            ))}
          </div>
        </div>
      </Panel>

      {/* 4) Arayüz, İmleç ve Animasyon */}
      <Panel id="ui" active={tab === "ui"}>
        <div data-shape-controls className="flex flex-col gap-2.5">
          <Row label="Sekme konumu">
            <Segmented
              options={[
                { value: "top", label: "Üst" },
                { value: "bottom", label: "Alt" },
                { value: "left", label: "Sol" },
                { value: "right", label: "Sağ" },
              ]}
              value={appearance.tabPosition}
              onChange={(value) => onChange({ tabPosition: value as AppearanceSettings["tabPosition"] })}
              columns={4}
              label="Sekme şeridi konumu"
            />
          </Row>
          <Row label="Sekme biçimi">
            <Segmented
              options={[
                { value: "rounded", label: "Yuvarlak" },
                { value: "square", label: "Kare" },
                { value: "pill", label: "Kapsül" },
              ]}
              value={appearance.tabStyle}
              onChange={(value) => onChange({ tabStyle: value as AppearanceSettings["tabStyle"] })}
              label="Sekme köşe biçimi"
            />
          </Row>

          <SubTitle icon={Shapes} text={`Sayfa geçişi (${PAGE_TRANSITIONS.length})`} />
          <div className="grid grid-cols-3 gap-1.5" data-page-transitions>
            {PAGE_TRANSITIONS.map((item) => {
              const active = appearance.pageTransition === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  data-page-transition={item.id}
                  onClick={() => onChange({ pageTransition: item.id })}
                  title={item.frames}
                  className={cn(
                    "truncate rounded-lg px-1.5 py-1 text-[calc(10px*var(--cn-text))] font-medium transition-colors",
                    active ? "bg-accent/15 text-accent ring-1 ring-accent/40" : "bg-ink/5 text-inkmuted hover:bg-ink/10",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <Slider
            label="Geçiş süresi"
            value={appearance.transitionSpeed}
            range={RANGES.transitionSpeed}
            step={0.01}
            unit="s"
            decimals={2}
            onChange={(value) => onChange({ transitionSpeed: value })}
          />

          <SubTitle icon={Sparkles} text={`İmleç (${CURSOR_OPTIONS.length})`} />
          <CursorStorePanel
            onApply={(roles, animations) => onChange({ cursorRoles: roles, cursorAnimations: animations || {}, cursorFile: "", cursorUrl: "", cursorName: "", cursorStyle: "default" })}
            onApplySingle={(cursor, name) => onChange({ cursorRoles: {}, cursorAnimations: cursor.frames.length > 1 ? { default: cursor } : {}, cursorFile: cursor.frames[0], cursorUrl: "", cursorName: name, cursorStyle: "default" })}
          />
          <div data-cursor-test className="flex flex-wrap items-center gap-1.5 rounded-xl bg-ink/5 p-2" aria-label="İmleç test alanı">
            <span className="rounded-md bg-surface px-2 py-1 text-[11px]">Normal Alan</span>
            <button type="button" className="rounded-md bg-surface px-2 py-1 text-[11px]">Buton / Link</button>
            <input aria-label="Yazı kutusu" placeholder="Yazı Kutusu" className="w-28 rounded-md bg-surface px-2 py-1 text-[11px]" />
            <button type="button" disabled className="cursor-not-allowed rounded-md bg-surface px-2 py-1 text-[11px] opacity-60">Yasak Alan</button>
          </div>

          {/* Kategori filtreleri: 35+ hazır imleç dokuz grupta toplanır. */}
          <div className="flex flex-wrap gap-1" role="group" aria-label="İmleç kategorileri">
            {CURSOR_CATEGORIES.map((category) => {
              const active = cursorCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCursorCategory(category)}
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[calc(9.5px*var(--cn-text))] font-medium transition-colors",
                    active ? "bg-accent/15 text-accent ring-1 ring-accent/40" : "bg-ink/6 text-inkmuted hover:bg-ink/10",
                  )}
                >
                  {category}
                </button>
              );
            })}
          </div>

          {/* Görsel galeri: her seçenek gerçek imleç önizlemesi taşır. */}
          <div className="grid grid-cols-4 gap-1.5" data-cursor-gallery aria-label="İmleç galerisi">
            {shownCursors.map((item) => {
              const active = appearance.cursorStyle === item.id && !appearance.cursorFile && !appearance.cursorUrl;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  data-cursor-id={item.id}
                  onClick={() => pickCursor(item)}
                  title={`${item.category} · ${item.label}`}
                  className={cn(
                    "flex min-w-0 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-center transition-colors",
                    active ? "bg-accent/15 text-accent ring-1 ring-accent/40" : "bg-ink/5 text-inkmuted hover:bg-ink/10",
                  )}
                >
                  <span className="grid h-8 w-8 place-items-center rounded-md bg-white/70" data-cursor-preview>
                    {item.preview ? (
                      <img
                        src={item.preview}
                        alt=""
                        draggable={false}
                        className="max-h-6 max-w-6"
                        style={{ cursor: item.css }}
                      />
                    ) : (
                      item.id === "pointer" ? <Hand size={15} strokeWidth={1.5} aria-hidden /> : <MousePointer2 size={15} strokeWidth={1.5} aria-hidden />
                    )}
                  </span>
                  <span className="w-full truncate text-[calc(9px*var(--cn-text))] font-medium">{item.label}</span>
                </button>
              );
            })}
          </div>

          <Slider
            label="İmleç boyu"
            value={appearance.cursorSize}
            range={RANGES.cursorSize}
            step={1}
            unit="px"
            onChange={(value) => applyCursorEverywhere({ cursorSize: value })}
          />

          {/* Kendi dosyasını yükleme: .cur / .png / .svg / .gif → data URL */}
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent/12 px-2 py-1.5 text-[calc(10.5px*var(--cn-text))] font-semibold text-accent transition-colors hover:bg-accent/20">
              <Upload size={12} strokeWidth={1.7} />
              Kendi imlecini yükle
              <input
                type="file"
                accept=".cur,.png,.svg,.gif,image/png,image/svg+xml,image/gif"
                aria-label="İmleç dosyası yükle"
                className="sr-only"
                onChange={(event) => {
                  void chooseFile(event.target.files?.[0] ?? null);
                  event.currentTarget.value = "";
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => void exploreCursors()}
              className="flex items-center gap-1.5 rounded-lg bg-ink/6 px-2 py-1.5 text-[calc(10.5px*var(--cn-text))] font-medium text-ink transition-colors hover:bg-ink/10"
            >
              <Globe2 size={12} strokeWidth={1.5} aria-hidden /> Ücretsiz İmleç Keşfet
            </button>
            <button
              type="button"
              aria-label="Sweezy imleç galerisi"
              onClick={() => void exploreCursors("https://www.sweezy-cursors.com/")}
              className="rounded-lg bg-ink/6 px-2 py-1.5 text-[calc(10.5px*var(--cn-text))] font-medium text-ink transition-colors hover:bg-ink/10"
            >
              <Sparkles size={12} strokeWidth={1.5} className="mr-1 inline" aria-hidden /> Sweezy
            </button>
            {appearance.cursorFile ? (
              <button
                type="button"
                onClick={clearCustomCursor}
                className="rounded-lg bg-red-500/10 px-2 py-1.5 text-[calc(10.5px*var(--cn-text))] font-medium text-red-500 transition-colors hover:bg-red-500/15"
              >
                Yüklenen imleci kaldır
              </button>
            ) : null}
          </div>

          {appearance.cursorFile ? (
            <div className="flex items-center gap-2 rounded-lg bg-ink/5 px-2 py-1.5">
              <img src={appearance.cursorFile} alt="" className="h-5 w-5 shrink-0 object-contain" />
              <span className="min-w-0 flex-1 truncate text-[calc(10px*var(--cn-text))] text-inkmuted">
                {appearance.cursorName || "Yüklenen imleç"}
              </span>
              <span className="shrink-0 rounded-full bg-emerald-500/12 px-1.5 py-px text-[calc(9px*var(--cn-text))] font-semibold text-emerald-600">
                etkin
              </span>
            </div>
          ) : null}

          {downloadedCursor && !appearance.cursorFile ? (
            <button
              type="button"
              onClick={() => void useDownloaded()}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500/12 px-2 py-1.5 text-left text-[calc(10.5px*var(--cn-text))] font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20"
            >
              <ImagePlus size={12} strokeWidth={1.7} />
              İndirileni uygula: {downloadedCursor.name}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void useDownloaded()}
              className="text-left text-[calc(9.5px*var(--cn-text))] font-medium text-inkmuted underline-offset-2 hover:text-accent hover:underline"
            >
              Son indirilen imleci uygula
            </button>
          )}

          {cursorNotice ? (
            <p role="status" className="rounded-lg bg-accent/8 px-2 py-1.5 text-[calc(9.5px*var(--cn-text))] leading-relaxed text-inkmuted">
              {cursorNotice}
            </p>
          ) : null}

          <TextField
            label="Özel imleç"
            value={appearance.cursorUrl}
            placeholder="https://…/imlec.cur veya .png"
            ariaLabel="Özel imleç adresi"
            onChange={(value) => applyCursorEverywhere({ cursorUrl: value })}
          />

          <SubTitle icon={Shapes} text="Şekil, boyut ve efekt" />
          <Slider
            label="Köşe yuvarlaklığı"
            value={appearance.radius}
            range={RANGES.radius}
            step={1}
            unit="px"
            onChange={(value) => onChange({ radius: value })}
          />
          <Slider
            label="Kenar çubuğu"
            value={appearance.sidebarWidth}
            range={RANGES.sidebarWidth}
            step={2}
            unit="px"
            onChange={(value) => onChange({ sidebarWidth: value })}
          />
          <Slider
            label="Sekme yüksekliği"
            value={appearance.tabHeight}
            range={RANGES.tabHeight}
            step={1}
            unit="px"
            onChange={(value) => onChange({ tabHeight: value })}
          />
          <Slider
            label="Adres çubuğu"
            value={appearance.addressBarHeight}
            range={RANGES.addressBarHeight}
            step={1}
            unit="px"
            onChange={(value) => onChange({ addressBarHeight: value })}
          />
          <Slider
            label="Buzlu cam"
            value={appearance.blur}
            range={RANGES.blur}
            step={1}
            unit="px"
            onChange={(value) => onChange({ blur: value })}
          />
          <Slider
            label="Saydamlık"
            value={appearance.surfaceOpacity}
            range={RANGES.surfaceOpacity}
            step={0.05}
            decimals={2}
            onChange={(value) => onChange({ surfaceOpacity: value })}
          />
          <Slider
            label="Animasyon hızı"
            value={appearance.animationSpeed}
            range={RANGES.animationSpeed}
            step={0.1}
            unit="×"
            decimals={1}
            onChange={(value) => onChange({ animationSpeed: value })}
          />
          <Slider
            label="Kenarlık"
            value={appearance.borderWidth}
            range={RANGES.borderWidth}
            step={0.5}
            unit="px"
            decimals={1}
            onChange={(value) => onChange({ borderWidth: value })}
          />
          <Slider
            label="Gölge"
            value={appearance.shadowStrength}
            range={RANGES.shadowStrength}
            step={0.05}
            decimals={2}
            onChange={(value) => onChange({ shadowStrength: value })}
          />
          <Row label="Yoğunluk">
            <Segmented
              options={[
                { value: "comfortable", label: "Ferah" },
                { value: "compact", label: "Sıkı" },
              ]}
              value={appearance.density}
              onChange={(value) => onChange({ density: value as AppearanceSettings["density"] })}
              label="Yerleşim yoğunluğu"
            />
          </Row>
          <Slider
            label="Ana sayfa genişliği"
            value={appearance.homeMaxWidth}
            range={RANGES.homeMaxWidth}
            step={10}
            unit="px"
            onChange={(value) => onChange({ homeMaxWidth: value })}
          />
          <Slider
            label="Araç çubuğu ikonu"
            value={appearance.iconSize}
            range={RANGES.iconSize}
            step={1}
            unit="px"
            onChange={(value) => onChange({ iconSize: value })}
          />
          <Slider
            label="Odak halkası"
            value={appearance.focusRing}
            range={RANGES.focusRing}
            step={0.5}
            unit="px"
            decimals={1}
            onChange={(value) => onChange({ focusRing: value })}
          />
          <Slider
            label="Kaydırma çubuğu"
            value={appearance.scrollbarWidth}
            range={RANGES.scrollbarWidth}
            step={1}
            unit="px"
            onChange={(value) => onChange({ scrollbarWidth: value })}
          />

          <TextField
            label="Özel CSS"
            value={appearance.customCss}
            placeholder=".tab { border-radius: 0 }"
            ariaLabel="Özel CSS"
            multiline
            onChange={(value) => onChange({ customCss: value })}
          />

          <SubTitle icon={SlidersHorizontal} text={`Gelişmiş ince ayarlar (${advancedIds("ui").length})`} />
          <div data-advanced-options="ui" className="grid grid-cols-1 gap-1.5">
            {advancedIds("ui").map(([id, spec]) => (
              <AdvancedOption
                key={id}
                id={id}
                spec={spec}
                value={(appearance as unknown as Record<string, unknown>)[id]}
                onChange={(value) => onChange({ [id]: value } as Partial<AppearanceSettings>)}
              />
            ))}
          </div>
        </div>
      </Panel>

      <p className="text-[calc(10px*var(--cn-text))] leading-snug text-inkmuted/60">
        Tüm ayarlar anında uygulanır ve bu cihazda saklanır. Varsayılan tema orta gökyüzü
        mavisidir ({DEFAULT_APPEARANCE.colorWindow}); hiçbir yüzey beyaz değildir.
      </p>
    </div>
  );
}

/** Verilen sekmeye ait gelişmiş seçenekler (kimlik + kayıt). */
function advancedIds(tab: AppearanceTabId): [string, AdvancedSpec][] {
  return Object.entries(ADVANCED_SPECS).filter(([, spec]) => spec.tab === tab) as [
    string,
    AdvancedSpec,
  ][];
}

/**
 * Gelişmiş seçenek satırı: sayı → kaydırıcı, seçenek → segment, metin → giriş.
 *
 * Görsel alanlarında ayrıca **dosyadan seç** düğmesi vardır: fotoğraf/GIF
 * `data:` adresine çevrilip aynı ayara yazılır (en çok ~300 KB).
 */
function AdvancedOption({
  id,
  spec,
  value,
  onChange,
}: {
  id: string;
  spec: AdvancedSpec;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  if (spec.kind === "number") {
    const numeric = typeof value === "number" ? value : spec.default;
    return (
      <div data-advanced={id} className="flex flex-col gap-1 rounded-lg bg-ink/4 px-2 py-1.5">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[calc(10.5px*var(--cn-text))] text-ink">{spec.label}</span>
          <span className="shrink-0 text-[calc(10px*var(--cn-text))] font-medium tabular-nums text-inkmuted">
            {numeric}
            {spec.unit ?? ""}
          </span>
        </span>
        <input
          type="range"
          min={spec.min}
          max={spec.max}
          step={spec.step}
          value={numeric}
          aria-label={spec.label}
          onChange={(event) => onChange(Number(event.target.value))}
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-ink/15 accent-[var(--color-accent)]"
        />
      </div>
    );
  }

  if (spec.kind === "boolean") {
    const enabled = typeof value === "boolean" ? value : spec.default;
    return (
      <div data-advanced={id} className="flex items-center gap-2 rounded-lg bg-ink/4 px-2 py-1.5">
        <span className="min-w-0 flex-1 truncate text-[calc(10.5px*var(--cn-text))] text-ink">
          {spec.label}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={spec.label}
          onClick={() => onChange(!enabled)}
          className={cn(
            "relative h-4 w-8 shrink-0 rounded-full transition-colors",
            enabled ? "bg-accent" : "bg-ink/20",
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 h-3 w-3 rounded-full bg-surface transition-all",
              enabled ? "left-4" : "left-0.5",
            )}
          />
        </button>
      </div>
    );
  }

  if (spec.kind === "enum") {
    const selected = typeof value === "string" ? value : spec.default;
    return (
      <div data-advanced={id} className="flex flex-col gap-1 rounded-lg bg-ink/4 px-2 py-1.5">
        <span className="truncate text-[calc(10.5px*var(--cn-text))] text-ink">{spec.label}</span>
        <div className="flex flex-wrap gap-1">
          {spec.options.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => onChange(option.id)}
              aria-pressed={selected === option.id}
              className={cn(
                "rounded-md px-1.5 py-0.5 text-[calc(9.5px*var(--cn-text))] font-medium transition-colors",
                selected === option.id
                  ? "bg-accent/15 text-accent ring-1 ring-accent/30"
                  : "bg-ink/6 text-inkmuted hover:text-ink",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Metin: görsel adresi veya serbest değer + dosyadan seç.
  const text = typeof value === "string" ? value : spec.default;
  const isImage = id.endsWith("Image");
  return (
    <div data-advanced={id} className="flex flex-col gap-1 rounded-lg bg-ink/4 px-2 py-1.5">
      <span className="truncate text-[calc(10.5px*var(--cn-text))] text-ink">{spec.label}</span>
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={text}
          placeholder={spec.placeholder}
          aria-label={spec.label}
          spellCheck={false}
          onChange={(event) => onChange(event.target.value.slice(0, spec.max))}
          className="h-7 min-w-0 flex-1 rounded-md bg-panel px-2 text-[calc(10px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 focus:ring-accent/40"
        />
        {isImage && (
          <label
            title="Dosyadan seç (fotoğraf/GIF)"
            className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-md bg-accent/12 text-accent transition hover:bg-accent/20"
          >
            <ImagePlus size={12} strokeWidth={1.5} />
            <input
              type="file"
              accept="image/*,.gif"
              className="hidden"
              aria-label={`${spec.label} dosyadan seç`}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (file.size > 320 * 1024) {
                  // localStorage şişmesin: 320 KB üstü kabul edilmez.
                  onChange("");
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                  const result = String(reader.result ?? "");
                  if (result.startsWith("data:image/")) onChange(result.slice(0, spec.max));
                };
                reader.readAsDataURL(file);
              }}
            />
          </label>
        )}
      </div>
      {text.startsWith("data:image/") && (
        <img src={text} alt="" className="mt-1 h-10 w-full rounded-md object-cover ring-1 ring-ink/10" />
      )}
    </div>
  );
}

function Panel({
  id,
  active,
  children,
}: {
  id: AppearanceTabId;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`cn-panel-${id}`}
      aria-labelledby={`cn-tab-${id}`}
      data-appearance-panel={id}
      hidden={!active}
      className={cn("flex flex-col gap-2.5", !active && "hidden")}
    >
      {children}
    </div>
  );
}

/** Yerel imleç dosyasını data URL'ye çevirir (60 KB'lık tipik .cur dosyaları için yeterli). */
function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

function SubTitle({ icon: Icon, text }: { icon: typeof Palette; text: string }) {
  return (
    <div className="mt-1 flex items-center gap-2">
      <Icon size={12} strokeWidth={1.5} className="text-inkmuted" />
      <h4 className="text-[calc(10px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted">
        {text}
      </h4>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-[104px] shrink-0 text-[calc(12px*var(--cn-text))] text-ink">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  ariaLabel,
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  multiline?: boolean;
}) {
  const className =
    "min-w-0 flex-1 rounded-lg bg-ink/6 px-2 py-1.5 text-[calc(11px*var(--cn-text))] text-ink outline-none ring-1 ring-transparent focus:ring-accent/40";
  return (
    <label className="flex items-start gap-3">
      <span className="w-[104px] shrink-0 pt-1.5 text-[calc(12px*var(--cn-text))] text-ink">{label}</span>
      {multiline ? (
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          aria-label={ariaLabel ?? label}
          spellCheck={false}
          rows={3}
          className={cn(className, "resize-y font-mono")}
        />
      ) : (
        <input
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          aria-label={ariaLabel ?? label}
          spellCheck={false}
          className={className}
        />
      )}
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted">{label}</span>
      <span className="relative flex h-8 items-center gap-1.5 rounded-lg bg-ink/6 px-1.5">
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={`${label} rengi`}
          className="h-5 w-5 shrink-0 cursor-pointer rounded-[5px] border-0 bg-transparent p-0"
        />
        <span className="truncate text-[calc(10px*var(--cn-text))] font-medium uppercase text-inkmuted">
          {value.replace("#", "")}
        </span>
      </span>
    </label>
  );
}

function Slider({
  label,
  value,
  range,
  step,
  unit = "",
  decimals = 0,
  onChange,
}: {
  label: string;
  value: number;
  range: readonly [number, number];
  step: number;
  unit?: string;
  decimals?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center gap-3">
      <span className="w-[104px] shrink-0 text-[calc(12px*var(--cn-text))] text-ink">{label}</span>
      <input
        type="range"
        min={range[0]}
        max={range[1]}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label={label}
        className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-ink/15 accent-[var(--color-accent)]"
      />
      <span className="w-[52px] shrink-0 text-right text-[calc(10.5px*var(--cn-text))] font-medium tabular-nums text-inkmuted">
        {value.toFixed(decimals)}
        {unit}
      </span>
    </label>
  );
}
