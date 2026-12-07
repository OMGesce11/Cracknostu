import { Palette, RotateCcw, Shapes, Type } from "lucide-react";
import {
  APPEARANCE_OPTION_COUNT,
  DEFAULT_APPEARANCE,
  FONT_OPTIONS,
  RANGES,
  THEME_PACKS,
  packColors,
  type AppearanceSettings,
  type FontId,
} from "../lib/appearance";
import { cn } from "../lib/utils";
import { Segmented } from "./Segmented";

type AppearanceStudioProps = {
  appearance: AppearanceSettings;
  onChange: (patch: Partial<AppearanceSettings>) => void;
  onReset: () => void;
};

/**
 * "Görünüm" panelinin kişiselleştirme merkezi.
 *
 * 53 seçenek dört grupta toplanır ve **her değişiklik anında** uygulanır
 * (`applyAppearance` CSS değişkenlerini köke yazar). Kalıcılık
 * `preferences.appearance` üzerinden `localStorage`dadır.
 */
export function AppearanceStudio({ appearance, onChange, onReset }: AppearanceStudioProps) {
  return (
    <div className="flex flex-col gap-5" data-appearance-studio>
      <section>
        <div className="mb-2.5 flex items-center gap-2">
          <Palette size={13} strokeWidth={1.5} className="text-inkmuted" />
          <h3 className="text-[calc(11px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted">
            Tema paketleri
          </h3>
          <span className="rounded-full bg-accent/12 px-1.5 py-px text-[calc(9.5px*var(--cn-text))] font-semibold text-accent">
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
      </section>

      <Divider />

      <section>
        <Title icon={Palette} text="Renkler (10)" />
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
      </section>

      <Divider />

      <section>
        <Title icon={Type} text="Tipografi (9)" />
        <div className="flex flex-col gap-2.5" data-typography-controls>
          <Row label="Yazı tipi">
            <Segmented
              options={FONT_OPTIONS.map((font) => ({ value: font.value, label: font.label }))}
              value={appearance.fontFamily}
              onChange={(value) => onChange({ fontFamily: value as FontId })}
              columns={3}
              label="Arayüz yazı tipi"
            />
          </Row>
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
          <Slider
            label="Başlık ölçeği"
            value={appearance.headingScale}
            range={RANGES.headingScale}
            step={0.05}
            decimals={2}
            onChange={(value) => onChange({ headingScale: value })}
          />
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
          <Slider
            label="İkon çizgisi"
            value={appearance.iconStroke}
            range={RANGES.iconStroke}
            step={0.25}
            unit="px"
            decimals={2}
            onChange={(value) => onChange({ iconStroke: value })}
          />
        </div>
      </section>

      <Divider />

      <section>
        <Title icon={Shapes} text="Şekil, boyut ve efekt (14)" />
        <div className="flex flex-col gap-2.5" data-shape-controls>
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
        </div>
      </section>

      <p className="text-[calc(10px*var(--cn-text))] leading-snug text-inkmuted/60">
        Tüm ayarlar anında uygulanır ve bu cihazda saklanır. Varsayılan tema orta gökyüzü
        mavisidir ({DEFAULT_APPEARANCE.colorWindow}); hiçbir yüzey beyaz değildir.
      </p>
    </div>
  );
}

function Title({ icon: Icon, text }: { icon: typeof Palette; text: string }) {
  return (
    <div className="mb-2.5 flex items-center gap-2">
      <Icon size={13} strokeWidth={1.5} className="text-inkmuted" />
      <h3 className="text-[calc(11px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted">
        {text}
      </h3>
    </div>
  );
}

function Divider() {
  return <div className="h-px w-full bg-ink/8" />;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-[104px] shrink-0 text-[calc(12px*var(--cn-text))] text-ink">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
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
