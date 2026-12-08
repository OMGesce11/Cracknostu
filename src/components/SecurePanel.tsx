import {
  Check,
  Fingerprint,
  Globe,
  KeyRound,
  LoaderCircle,
  Lock,
  ShieldCheck,
  Sparkles,
  Unlock,
} from "lucide-react";
import { useState } from "react";
import { DOH_PRESETS, dohEndpoint, dohLabel, validateCustomDoh, type DohConfig } from "../lib/doh";
import type { DohProbe, SealStatus, SealTest } from "../lib/seal";
import { cn } from "../lib/utils";

type SecurePanelProps = {
  status: SealStatus | null;
  /** Mühür durumunu yeniden okur. */
  onRefresh: () => Promise<void>;
  onNotice: (text: string, tone?: "info" | "error") => void;
  /** Motoru sınar (64+ karakter, benzersizlik, gidiş-dönüş). */
  onSelfTest: () => Promise<SealTest | null>;
  onMasterSet: (password: string) => Promise<boolean>;
  onMasterClear: (password: string) => Promise<boolean>;
  onLock: () => Promise<void>;
  /** DoH uç noktasını gerçekten dener. */
  onProbe: (server: string) => Promise<DohProbe | null>;
  doh: DohConfig;
  onDoh: (patch: Partial<DohConfig>) => void;
};

/**
 * Ayarlar → Gizlilik: cihaz mührü, ana parola ve şifreli DNS.
 *
 * Mühür bölümü cihaz anahtarının parmak izini ve «gizli dil» sözlüğünü
 * gösterir; anahtar hiçbir zaman arayüze verilmez. DoH seçimi kaydedilir ve
 * “Bağlantıyı sına” gerçek bir DNS sorgusu gönderir.
 */
export function SecurePanel({
  status,
  onRefresh,
  onNotice,
  onSelfTest,
  onMasterSet,
  onMasterClear,
  onLock,
  onProbe,
  doh,
  onDoh,
}: SecurePanelProps) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState("");
  const [test, setTest] = useState<SealTest | null>(null);
  const [probe, setProbe] = useState<DohProbe | null>(null);

  const custom = validateCustomDoh(doh.custom);

  const runSelfTest = async () => {
    setBusy("test");
    const result = await onSelfTest();
    setBusy("");
    if (!result) {
      onNotice("Motor sınaması yalnızca masaüstü uygulamasında çalışır", "error");
      return;
    }
    setTest(result);
    onNotice(result.ok ? "Motor sınaması geçti · kodlar 64+ karakter ve benzersiz" : "Motor sınaması başarısız", result.ok ? "info" : "error");
  };

  const setMaster = async () => {
    if (password.trim().length < 8) {
      onNotice("Ana parola en az 8 karakter olmalı", "error");
      return;
    }
    setBusy("master");
    const ok = await onMasterSet(password);
    setBusy("");
    if (ok) {
      setPassword("");
      onNotice("Ana parola tanımlandı · açılışta kilit ekranı görünecek");
    }
  };

  const clearMaster = async () => {
    if (!password.trim()) {
      onNotice("Kaldırmak için ana parolayı yazın", "error");
      return;
    }
    setBusy("clear");
    const ok = await onMasterClear(password);
    setBusy("");
    if (ok) {
      setPassword("");
      onNotice("Ana parola kaldırıldı");
    }
  };

  const runProbe = async () => {
    const endpoint = dohEndpoint(doh);
    if (!endpoint) {
      onNotice("Sistem varsayılanı için sonda yok; bir sağlayıcı seçin", "error");
      return;
    }
    setBusy("probe");
    const result = await onProbe(endpoint);
    setBusy("");
    setProbe(result);
    if (result) onNotice(result.message, result.ok ? "info" : "error");
  };

  return (
    <div className="flex flex-col gap-5" data-secure-panel>
      {/* ---------------- Cihaz mührü ---------------- */}
      <section>
        <div className="mb-2.5 flex items-center gap-2">
          <Fingerprint size={13} strokeWidth={1.5} className="text-inkmuted" />
          <h3 className="text-[calc(11px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted">
            Cihaz mührü ve gizli dil
          </h3>
          {status && (
            <span
              className={cn(
                "ml-auto rounded-full px-1.5 py-px text-[calc(9.5px*var(--cn-text))] font-semibold",
                status.locked ? "bg-[#f3dfe0] text-[#7a1d24]" : "bg-accent/12 text-accent",
              )}
            >
              {status.locked ? "Kilitli" : "Açık"}
            </span>
          )}
        </div>

        {!status && (
          <p className="rounded-lg bg-ink/5 px-2.5 py-2 text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted/80">
            Mühür yalnızca masaüstü uygulamasında (Rust motoru) kullanılabilir.
          </p>
        )}

        {status && (
          <div className="flex flex-col gap-2">
            <div className="rounded-xl bg-ink/5 px-2.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[calc(10px*var(--cn-text))] uppercase tracking-[0.08em] text-inkmuted/70">
                  Parmak izi
                </span>
                <span className="font-mono text-[calc(11.5px*var(--cn-text))] font-semibold tracking-[0.14em] text-ink">
                  {status.fingerprint}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-[calc(10px*var(--cn-text))] uppercase tracking-[0.08em] text-inkmuted/70">
                  Mühür kaynağı
                </span>
                <span className="text-[calc(11px*var(--cn-text))] text-ink">
                  {status.source === "keyring" ? "İşletim sistemi anahtarlığı" : "0600 izinli mühür dosyası"}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-[calc(10px*var(--cn-text))] uppercase tracking-[0.08em] text-inkmuted/70">
                  Şifreli kayıt
                </span>
                <span className="text-[calc(11px*var(--cn-text))] tabular-nums text-ink">
                  {Object.entries(status.counts)
                    .map(([key, value]) => `${key}: ${value}`)
                    .join(" · ") || "—"}
                </span>
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <Sparkles size={11} strokeWidth={1.5} className="text-accent" />
                <span className="text-[calc(10px*var(--cn-text))] font-medium text-inkmuted">
                  Bu cihaza özel gizli dil (96 belirteç)
                </span>
              </div>
              <p className="flex flex-wrap gap-1 rounded-lg bg-ink/5 px-2 py-1.5 font-mono text-[calc(10px*var(--cn-text))] leading-relaxed text-inkmuted/85">
                {status.dictionary.slice(0, 24).map((token) => (
                  <span key={token} className="rounded bg-surface/60 px-1">
                    {token}
                  </span>
                ))}
                {status.dictionary.length > 24 && (
                  <span className="rounded px-1 text-inkmuted/60">+{status.dictionary.length - 24}</span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void runSelfTest()}
                disabled={busy === "test" || status.locked}
                className="flex items-center gap-1.5 rounded-lg bg-accent/10 px-2.5 py-1.5 text-[calc(11px*var(--cn-text))] font-medium text-accent transition hover:bg-accent/16 disabled:opacity-40"
              >
                {busy === "test" ? (
                  <LoaderCircle size={12} strokeWidth={1.5} className="animate-spin" />
                ) : (
                  <ShieldCheck size={12} strokeWidth={1.5} />
                )}
                Motoru sına
              </button>
              <button
                type="button"
                onClick={() => void onRefresh()}
                className="rounded-lg px-2 py-1.5 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
              >
                Yenile
              </button>
            </div>

            {test && (
              <ul className="flex flex-col gap-0.5 rounded-lg bg-ink/5 px-2.5 py-2">
                <li className="flex items-center gap-1.5 text-[calc(10.5px*var(--cn-text))] font-medium text-ink">
                  {test.ok ? (
                    <Check size={11} strokeWidth={2} className="text-accent" />
                  ) : (
                    <Lock size={11} strokeWidth={2} className="text-[#7a1d24]" />
                  )}
                  {test.ok ? "Tüm kontroller geçti" : "Kontroller başarısız"}
                </li>
                {test.steps.map((step) => (
                  <li key={step} className="text-[calc(10px*var(--cn-text))] leading-snug text-inkmuted">
                    · {step}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <div className="h-px w-full bg-ink/8" />

      {/* ---------------- Ana parola ---------------- */}
      <section>
        <div className="mb-2.5 flex items-center gap-2">
          <KeyRound size={13} strokeWidth={1.5} className="text-inkmuted" />
          <h3 className="text-[calc(11px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted">
            Ana parola
          </h3>
        </div>

        <p className="mb-2 text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted/80">
          Tanımlarsan tarayıcı açılışında kilit ekranı çıkar; cihaz anahtarı bu parolayla
          sarmalanır. Parolayı kaybedersen şifreli kayıtlar açılamaz.
        </p>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Ana parola (en az 8 karakter)"
            aria-label="Ana parola"
            autoComplete="new-password"
            className="h-8 min-w-0 flex-1 select-text rounded-lg bg-surface/70 px-2 text-[calc(11.5px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 focus:ring-accent/40"
          />
          <button
            type="button"
            onClick={() => void setMaster()}
            disabled={!status || busy === "master"}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-accent px-2.5 text-[calc(11px*var(--cn-text))] font-semibold text-surface transition hover:bg-accent/90 disabled:opacity-40"
          >
            {busy === "master" ? (
              <LoaderCircle size={12} strokeWidth={1.5} className="animate-spin" />
            ) : (
              <Lock size={12} strokeWidth={1.5} />
            )}
            {status?.master ? "Parolayı değiştir" : "Parola tanımla"}
          </button>
          {status?.master && (
            <>
              <button
                type="button"
                onClick={() => void clearMaster()}
                disabled={busy === "clear"}
                className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-[calc(11px*var(--cn-text))] font-medium text-[#7a1d24] transition hover:bg-[#f3dfe0] disabled:opacity-40"
              >
                <Unlock size={12} strokeWidth={1.5} />
                Kaldır
              </button>
              <button
                type="button"
                onClick={() => void onLock()}
                className="h-8 rounded-lg px-2 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
              >
                Şimdi kilitle
              </button>
            </>
          )}
        </div>
      </section>

      <div className="h-px w-full bg-ink/8" />

      {/* ---------------- DoH ---------------- */}
      <section data-doh-panel>
        <div className="mb-2.5 flex items-center gap-2">
          <Globe size={13} strokeWidth={1.5} className="text-inkmuted" />
          <h3 className="text-[calc(11px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted">
            Şifreli DNS (DoH)
          </h3>
          <span className="ml-auto rounded-full bg-accent/12 px-1.5 py-px text-[calc(9.5px*var(--cn-text))] font-semibold text-accent">
            {dohLabel(doh)}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          {DOH_PRESETS.map((preset) => {
            const active = doh.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onDoh({ id: preset.id })}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors",
                  active ? "bg-accent/12" : "hover:bg-ink/6",
                )}
              >
                <span
                  className={cn(
                    "grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full ring-1",
                    active ? "bg-accent ring-accent" : "ring-ink/25",
                  )}
                >
                  {active && <span className="h-1.5 w-1.5 rounded-full bg-surface" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[calc(11.5px*var(--cn-text))] font-medium text-ink">
                    {preset.label}
                  </span>
                  <span className="block text-[calc(10px*var(--cn-text))] text-inkmuted/70">
                    {preset.detail}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {doh.id === "custom" && (
          <div className="mt-2 flex flex-col gap-1">
            <input
              value={doh.custom}
              onChange={(event) => onDoh({ custom: event.target.value })}
              placeholder="https://dns.ornek.com/dns-query"
              aria-label="Özel DoH sunucusu"
              spellCheck={false}
              className="h-8 select-text rounded-lg bg-surface/70 px-2 font-mono text-[calc(10.5px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 focus:ring-accent/40"
            />
            <span
              className={cn(
                "text-[calc(10px*var(--cn-text))]",
                custom.ok ? "text-inkmuted/70" : "text-[#7a1d24]",
              )}
            >
              {custom.message}
            </span>
          </div>
        )}

        <div className="mt-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void runProbe()}
            disabled={busy === "probe"}
            className="flex items-center gap-1.5 rounded-lg bg-accent/10 px-2.5 py-1.5 text-[calc(11px*var(--cn-text))] font-medium text-accent transition hover:bg-accent/16 disabled:opacity-40"
          >
            {busy === "probe" ? (
              <LoaderCircle size={12} strokeWidth={1.5} className="animate-spin" />
            ) : (
              <Globe size={12} strokeWidth={1.5} />
            )}
            Bağlantıyı sına
          </button>
          {probe && (
            <span className="text-[calc(10px*var(--cn-text))] text-inkmuted">
              {probe.ok ? `✓ ${probe.ms} ms` : `✗ ${probe.message}`}
            </span>
          )}
        </div>

        <p className="mt-2 text-[calc(10px*var(--cn-text))] leading-snug text-inkmuted/60">
          Varsayılan <span className="font-medium text-inkmuted">Sistem Varsayılanı (Kapalı)</span>:
          DoH zorlanmaz, işletim sisteminin çözümleyicisi kullanılır. Seçim kaydedilir ve sonda
          ile doğrulanır; WebView ağ yığınına hiçbir bayrak/ortam değişkeni eklenmez, bu yüzden
          DoH seçimi bağlantıyı kilitleyemez. Sistem geneli DoH için işletim sistemi ayarını
          kullanın.
        </p>
      </section>
    </div>
  );
}
