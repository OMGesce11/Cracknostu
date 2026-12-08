/**
 * PeerJS sinyal köprüsü.
 *
 * **Sunucu yok** iddiası şu şekilde doğru kalır: PeerJS yalnızca *el sıkışma*
 * (SDP/ICE) için kullanılır; tarayıcı görüntüsü, imleçler ve ses **doğrudan
 * iki cihaz arasında** (P2P, DTLS-SRTP) akar. Hiçbir medya, hiçbir kayıt
 * sunucuya gitmez.
 *
 * PeerJS anahtarı varsayılan olarak herkese açık bulut sunucusudur
 * (`0.peerjs.com`). Kurumsal/kapalı ağlar için kendi sunucunuzu
 * `createPeerJsFactory({ host, port, path, secure })` ile verebilirsiniz.
 *
 * Modül **tembel** yüklenir (`import("peerjs")`): tarayıcı önizlemesinde ve
 * testlerde gereksiz 90 KB paketlenmez, ağ yoksa uygulama çalışmaya devam eder.
 */

import type { PeerFactory, PeerHandleLike } from "./coBrowseClient";

/** Varsayılan sinyal sunucusu. */
export const DEFAULT_SIGNAL_HOST = "0.peerjs.com";
export const DEFAULT_SIGNAL_PORT = 443;
export const DEFAULT_SIGNAL_PATH = "/";

/** STUN sunucuları (NAT arkasından doğrudan bağlantı için). */
export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:global.stun.twilio.com:3478" },
];

export type SignalOptions = {
  host?: string;
  port?: number;
  path?: string;
  secure?: boolean;
  /** Hata ayıklama seviyesi (0 = sessiz). */
  debug?: number;
};

/** Kullanıcıya gösterilen kısa açıklama. */
export const SIGNAL_DISCLOSURE =
  "El sıkışma için halka açık PeerJS sinyal sunucusu kullanılır; görüntü, imleç ve ses yalnızca cihazlar arasında (P2P) akar.";

/**
 * PeerJS tabanlı `PeerFactory` üretir.
 *
 * Peer nesnesi `PeerHandleLike` yüzeyine uyar; tip dönüşümü burada tek noktada
 * yapılır (uygulamanın geri kalanı PeerJS'e bağımlı değil).
 */
export async function createPeerJsFactory(options: SignalOptions = {}): Promise<PeerFactory> {
  const module = (await import("peerjs")) as unknown as {
    Peer?: new (id: string, config?: unknown) => unknown;
    default?: new (id: string, config?: unknown) => unknown;
  };
  const PeerCtor = module.Peer ?? module.default;
  if (!PeerCtor) throw new Error("PeerJS yüklenemedi");

  const config = {
    debug: options.debug ?? 0,
    host: options.host ?? DEFAULT_SIGNAL_HOST,
    port: options.port ?? DEFAULT_SIGNAL_PORT,
    path: options.path ?? DEFAULT_SIGNAL_PATH,
    secure: options.secure ?? true,
    config: { iceServers: DEFAULT_ICE_SERVERS },
  };

  return async (id: string) => new PeerCtor(id, config) as unknown as PeerHandleLike;
}
