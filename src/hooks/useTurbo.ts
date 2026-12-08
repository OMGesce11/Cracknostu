/**
 * Akıllı Hızlandırma ve Bağlantı Kurtarma motorunun React tarafı.
 *
 * Üç işi vardır:
 *  • **Ayarlar** — Rust (`turbo_settings`) ile iki yönlü eşitlenir, arayüzdeki
 *    tercih kaydına da yazılır (Ayarlar → Performans ve Ağ).
 *  • **Ölçüm** — etkin sekmenin sayaçları (`turbo_stats`) düzenli okunur.
 *  • **Kurtarma** — Rust'ın `turbo-event` olayları dinlenir, 10 sn zaman aşımı
 *    veya 5xx sonrası üç seçenekli kurtarma ekranı kurulur; seçenekler
 *    `turbo_recover_open` / `turbo_retry_start` komutlarına bağlanır.
 *
 * Ayrıca 4 saniyelik "yavaş yükleme" eşiğini ölçer: ilerleme çubuğu ve
 * "⚡ Hızlı Okuma Moduna Geç" düğmesi buradan beslenir.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  buildRecoveryOffer,
  emptyStats,
  isSlowLoading,
  loadProgress,
  normalizeTurbo,
  normalizeTurboEvent,
  type ProbeResult,
  type RecoveryOffer,
  type RecoveryOptionId,
  type TurboSettings,
  type TurboStats,
} from "../lib/turbo";
import {
  onTurboEvent,
  turboApply,
  turboClearCache,
  turboProbe,
  turboReadSettings,
  turboRecover,
  turboRecoverOpen,
  turboRetryStart,
  turboRetryStop,
  turboSaveSettings,
  turboStats,
  turboTextMode,
} from "../lib/turboBridge";

/** Kurtarma ekranı durumu. */
export type RecoveryState = {
  offer: RecoveryOffer;
  /** Yapılan otomatik deneme sayısı. */
  attempt: number;
};

export type TurboEngine = {
  settings: TurboSettings;
  /** Ayar değiştirir; Rust'a ve tercihlere yazar. */
  update: (patch: Partial<TurboSettings>) => void;
  stats: TurboStats;
  probe: ProbeResult | null;
  /** Kurtarma panelindeki "Bağlantıyı sına" işlemi sürüyor mu? */
  probing: boolean;
  /** 4 saniyeyi geçen yükleme var mı? */
  slow: boolean;
  /** 0–96 arası ilerleme. */
  progress: number;
  recovery: RecoveryState | null;
  dismissRecovery: () => void;
  applyOption: (id: RecoveryOptionId) => Promise<void>;
  probeConnection: () => Promise<void>;
  clearCache: () => Promise<void>;
  fastRead: () => Promise<void>;
  textMode: boolean;
};

type Options = {
  /** Etkin sekme etiketi (webview kimliği). */
  label: string;
  /** Etkin sekmenin adresi (ana sayfada null). */
  url: string | null;
  /** Sekme şu anda yükleniyor mu? */
  loading: boolean;
  /** Tercihlerdeki kopya (Rust okunana kadar kullanılır). */
  stored: TurboSettings;
  /** Ayar değişince tercih kaydına yaz. */
  onSettings: (settings: TurboSettings) => void;
  onNotice: (text: string, tone?: "info" | "error") => void;
};

/** Sayaçları okuma aralığı (ms). */
const POLL_MS = 4_000;

export function useTurbo(options: Options): TurboEngine {
  const { label, url, loading, stored, onSettings, onNotice } = options;

  const [settings, setSettings] = useState<TurboSettings>(stored);
  const [stats, setStats] = useState<TurboStats>(emptyStats);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [probing, setProbing] = useState(false);
  const [recovery, setRecovery] = useState<RecoveryState | null>(null);
  const [clock, setClock] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);

  const settingsRef = useRef(settings);
  const labelRef = useRef(label);
  const urlRef = useRef(url ?? "");
  const recoveryRef = useRef(recovery);
  const noticeRef = useRef(onNotice);
  const hydrated = useRef(false);
  const saveTimer = useRef(0);

  settingsRef.current = settings;
  labelRef.current = label;
  urlRef.current = url ?? "";
  recoveryRef.current = recovery;
  noticeRef.current = onNotice;

  /* ---------------- Ayarlar: Rust ile eşitle ---------------- */

  useEffect(() => {
    let alive = true;
    void turboReadSettings().then((remote) => {
      if (!alive || !remote || hydrated.current) return;
      hydrated.current = true;
      setSettings(remote);
      onSettings(remote);
    });
    return () => {
      alive = false;
    };
    // Yalnızca açılışta: Rust'taki kayıt tercihlerden daha günceldir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = useCallback(
    (patch: Partial<TurboSettings>) => {
      // Güncelleme tek noktada hesaplanır: StrictMode'da iki kez çalışsa bile
      // aynı sonucu üretir (yan etki güncelleyicinin içinde değil).
      const next = normalizeTurbo({ ...settingsRef.current, ...patch });
      settingsRef.current = next;
      setSettings(next);
      onSettings(next);

      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        void turboSaveSettings(next);
        void turboApply();
      }, 220);
    },
    [onSettings],
  );

  useEffect(
    () => () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    },
    [],
  );

  /* ---------------- Yavaş yükleme ölçümü ---------------- */

  useEffect(() => {
    if (!loading) {
      setStartedAt(null);
      setClock(0);
      return;
    }
    setStartedAt(Date.now());
  }, [loading]);

  useEffect(() => {
    if (!startedAt) return;
    const timer = window.setInterval(() => setClock(Date.now()), 300);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const slow = useMemo(() => isSlowLoading(startedAt, clock || startedAt || 0), [startedAt, clock]);
  const progress = useMemo(() => loadProgress(startedAt, clock || startedAt || 0), [startedAt, clock]);

  /* ---------------- Sayaçlar ---------------- */

  useEffect(() => {
    if (!label || label === "home") {
      setStats(emptyStats());
      return;
    }
    let alive = true;

    const tick = () => {
      void turboStats(label).then((next) => {
        if (alive) setStats(next);
      });
    };

    tick();
    const timer = window.setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [label]);

  /* ---------------- Kurtarma olayları ---------------- */

  useEffect(() => {
    return onTurboEvent((raw) => {
      const event = normalizeTurboEvent(raw);
      if (!event.label || event.label !== labelRef.current) return;

      if (event.kind === "failed") {
        const target = event.url || urlRef.current;
        if (!target) return;

        const open = async () => {
          const wire = await turboRecover(target);
          const offer = buildRecoveryOffer({
            url: target,
            code: wire?.code || event.code,
            hasVault: Boolean(wire?.vault),
            autoRecover: settingsRef.current.autoRecover,
            vault: wire?.vault ?? undefined,
          });

          setRecovery({
            offer: wire?.archiveUrl ? { ...offer, archiveUrl: wire.archiveUrl } : offer,
            attempt: 0,
          });
          noticeRef.current(`${offer.failure.title} · Akıllı kurtarma açıldı`, "error");
        };

        void open();
        return;
      }

      if (event.kind === "recovering") {
        setRecovery((current) => (current ? { ...current, attempt: event.attempt } : current));
        return;
      }

      if (event.kind === "recovered") {
        setRecovery(null);
        setProbe(null);
        noticeRef.current("Sunucu yeniden yanıt veriyor · sayfa yükleniyor", "info");
      }
    });
  }, []);

  /* Sekme/adres değişince eski kurtarma ekranı ve deneme döngüsü kapanır. */
  useEffect(() => {
    setRecovery(null);
    setProbe(null);
    if (label) void turboRetryStop(label);
  }, [label, url]);

  /* ---------------- Kurtarma eylemleri ---------------- */

  const dismissRecovery = useCallback(() => {
    setRecovery(null);
    if (labelRef.current) void turboRetryStop(labelRef.current);
    onNotice("Kurtarma ekranı kapatıldı");
  }, [onNotice]);

  const applyOption = useCallback(
    async (id: RecoveryOptionId) => {
      const current = recoveryRef.current;
      if (!current) return;
      const target = current.offer.url;

      if (id === "vault" || id === "archive") {
        const opened = await turboRecoverOpen(labelRef.current, target, id);
        if (!opened) {
          onNotice(
            id === "vault"
              ? "Kasa kopyası yalnızca masaüstü uygulamasında açılır"
              : "Web Arşivi yalnızca masaüstü uygulamasında açılır",
            "error",
          );
          return;
        }
        setRecovery(null);
        onNotice(
          id === "vault" ? "Çevrimdışı kasa kopyası açıldı" : "Web Arşivi kopyası açıldı",
        );
        return;
      }

      const started = await turboRetryStart(labelRef.current, target);
      setRecovery((previous) =>
        previous ? { ...previous, attempt: Math.max(1, previous.attempt + 1) } : previous,
      );
      onNotice(
        started
          ? "Akıllı yeniden deneme başladı · 3 saniyede bir yoklanacak"
          : "Otomatik yeniden deneme yalnızca masaüstü uygulamasında çalışır",
        started ? "info" : "error",
      );
    },
    [onNotice],
  );

  /* ---------------- Panel eylemleri ---------------- */

  const probeConnection = useCallback(async () => {
    const target = urlRef.current;
    if (!target) {
      onNotice("Önce bir site açın", "error");
      return;
    }
    setProbing(true);
    const result = await turboProbe(target);
    setProbing(false);
    if (!result) {
      onNotice("Bağlantı kontrolü yalnızca masaüstü uygulamasında çalışır", "error");
      return;
    }
    setProbe(result);
    onNotice(result.online ? `${result.host} yanıt veriyor` : `${result.host || "Sunucu"} yanıt vermiyor`, result.online ? "info" : "error");
  }, [onNotice]);

  const clearCache = useCallback(async () => {
    const removed = await turboClearCache(labelRef.current);
    setStats((current) => ({ ...current, cacheHits: 0 }));
    onNotice(
      removed > 0
        ? `${removed} yerel kayıt silindi`
        : "Yerel önbellek zaten boştu (ya da masaüstü uygulaması değil)",
    );
  }, [onNotice]);

  const fastRead = useCallback(async () => {
    const applied = await turboTextMode(labelRef.current);
    if (!applied) {
      onNotice("Hızlı okuma modu yalnızca masaüstü uygulamasında çalışır", "error");
      return;
    }
    onNotice("Hızlı okuma modu: yalnızca metin gösteriliyor");
  }, [onNotice]);

  return {
    settings,
    update,
    stats,
    probe,
    probing,
    slow,
    progress,
    recovery,
    dismissRecovery,
    applyOption,
    probeConnection,
    clearCache,
    fastRead,
    textMode: stats.textMode,
  };
}
