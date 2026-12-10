/** Onaylı, akışlı RTCDataChannel aktarımı. Dosya hiçbir uçta bütünüyle RAM'e alınmaz. */
export const CHUNK_SIZE = 64 * 1024;
export const TRANSFER_WINDOW = 8 * CHUNK_SIZE;
export const BUFFER_LOW = 2 * CHUNK_SIZE;

export type P2PFileOffer = {
  id: string;
  senderName: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
};
export type TransferStatus = "offered" | "preparing" | "transferring" | "saving" | "complete" | "rejected" | "cancelled" | "error";
export type TransferView = {
  offer: P2PFileOffer;
  direction: "send" | "receive";
  status: TransferStatus;
  bytes: number;
  percent: number;
  path?: string;
  error?: string;
};
export type TransferSink = {
  write(chunk: Uint8Array): Promise<void>;
  close(): Promise<string>;
  abort(): Promise<void>;
};
export type TransferWire = {
  readonly readyState: string;
  readonly bufferedAmount: number;
  bufferedAmountLowThreshold: number;
  send(data: string | ArrayBuffer): void;
  addEventListener(type: string, handler: EventListener): void;
  removeEventListener(type: string, handler: EventListener): void;
};
export type FileSource = Pick<File, "name" | "size" | "type" | "slice">;
export type TransferControl = { p2p: 1; t: string; id: string; [key: string]: unknown };

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let index = 0;
  while (bytes >= 1024 && index < units.length - 1) { bytes /= 1024; index++; }
  return `${bytes.toLocaleString("tr-TR", { maximumFractionDigits: index ? 1 : 0 })} ${units[index]}`;
}

export function safeTransferName(value: string): string {
  const name = String(value).replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "-")
    .replace(/^[. ]+|[. ]+$/g, "");
  const parts = Array.from(name || "dosya");
  // UTF-8 dosya sistemi ad sınırı; uzantıyı da koru.
  const ext = /\.[\p{L}\p{N}]{1,16}$/u.exec(name)?.[0] || "";
  let stem = parts.join("");
  if (new TextEncoder().encode(stem).length > 200) {
    stem = name.slice(0, name.length - ext.length);
    while (new TextEncoder().encode(stem + ext).length > 200) stem = Array.from(stem).slice(0, -1).join("");
    stem += ext;
  }
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem) ? `_${stem}` : stem;
}

const active = (view: TransferView) => ["offered", "preparing", "transferring", "saving"].includes(view.status);
const percent = (bytes: number, total: number) => total ? Math.min(99, Math.floor(bytes * 100 / total)) : 0;
const validId = (value: unknown): value is string => typeof value === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(value);
const errorText = (cause: unknown) => cause instanceof Error ? cause.message : String(cause);

type Outgoing = { view: TransferView; file: FileSource; sent: number; accepted: boolean; pumping: boolean; finishing: boolean; abort: AbortController };
type Incoming = { view: TransferView; sink: TransferSink | null; queued: number; chain: Promise<void> };

export type PeerTransferOptions = {
  wire: TransferWire;
  senderName: () => string;
  peerName: () => string;
  createSink: (offer: P2PFileOffer) => Promise<TransferSink>;
  onChange: (view: TransferView) => void;
  idleMs?: number;
};

/** Bir bağlantıda her yönde bir dosya; aynı bağlantı ses/imleç/oda için açık kalır. */
export class PeerFileTransfer {
  private outgoing: Outgoing | null = null;
  private incoming: Incoming | null = null;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly options: PeerTransferOptions;
  constructor(options: PeerTransferOptions) { this.options = options; options.wire.bufferedAmountLowThreshold = BUFFER_LOW; }

  get sending(): boolean { return Boolean(this.outgoing && active(this.outgoing.view)); }
  get receiving(): boolean { return Boolean(this.incoming && active(this.incoming.view)); }
  private publish(view: TransferView, patch: Partial<TransferView> = {}) {
    Object.assign(view, patch);
    this.options.onChange({ ...view });
  }
  private control(t: string, id: string, fields: Record<string, unknown> = {}) {
    if (this.closed || this.options.wire.readyState !== "open") throw new Error("Dosya bağlantısı kapalı");
    this.options.wire.send(JSON.stringify({ p2p: 1, t, id, ...fields }));
  }
  private touch() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if ((this.outgoing?.accepted && this.sending) || (this.incoming?.sink && this.receiving)) {
      this.timer = setTimeout(() => {
        for (const item of [this.outgoing, this.incoming]) if (item && active(item.view)) this.fail(item.view.offer.id, "Aktarım yanıt vermedi; dosyayı yeniden gönderebilirsiniz");
      }, this.options.idleMs ?? 120_000);
    }
  }

  offer(file: FileSource): string {
    if (this.sending) throw new Error("Bu arkadaşınıza bir dosya zaten gönderiliyor");
    if (!Number.isSafeInteger(file.size) || file.size < 0) throw new Error("Dosya boyutu okunamadı");
    const offer: P2PFileOffer = { id: crypto.randomUUID(), senderName: this.options.senderName().slice(0, 64),
      fileName: safeTransferName(file.name), fileSize: file.size, mimeType: file.type.slice(0, 128) };
    const view: TransferView = { offer, direction: "send", status: "offered", bytes: 0, percent: 0 };
    this.outgoing = { view, file, sent: 0, accepted: false, pumping: false, finishing: false, abort: new AbortController() };
    this.control("offer", offer.id, { offer });
    this.publish(view);
    // file.slice/arrayBuffer kesinlikle burada çağrılmaz: Kabul Et beklenir.
    return offer.id;
  }

  async accept(id: string): Promise<void> {
    const item = this.incoming;
    if (!item || item.view.offer.id !== id || item.view.status !== "offered") return;
    this.publish(item.view, { status: "preparing" });
    try {
      const sink = await this.options.createSink(item.view.offer);
      if (this.closed || this.incoming !== item || (item.view.status as TransferStatus) !== "preparing") { await sink.abort(); return; }
      item.sink = sink;
      this.publish(item.view, { status: "transferring" });
      this.control("accept", id);
      this.touch();
    } catch (cause) { this.fail(id, errorText(cause)); }
  }

  reject(id: string): void {
    const item = this.incoming;
    if (!item || item.view.offer.id !== id || item.view.status !== "offered") return;
    this.control("reject", id);
    this.publish(item.view, { status: "rejected" });
  }
  cancel(id: string): void { this.fail(id, "Aktarım iptal edildi", "cancelled"); }

  handleControl(raw: unknown): boolean {
    if (!raw || typeof raw !== "object" || (raw as TransferControl).p2p !== 1) return false;
    const msg = raw as TransferControl;
    if (!validId(msg.id) || typeof msg.t !== "string" || this.closed) return true;
    try {
      if (msg.t === "offer") {
        const offer = msg.offer as P2PFileOffer;
        if (!offer || offer.id !== msg.id || typeof offer.fileName !== "string" || offer.fileName.length > 1024 ||
            !Number.isSafeInteger(offer.fileSize) || offer.fileSize < 0 || typeof offer.mimeType !== "string") return true;
        if (this.receiving) { this.control("reject", msg.id, { reason: "Alıcı başka bir dosya alıyor" }); return true; }
        // Ad, karşı tarafın iddiasından değil doğrulanmış bağlantıdan gelir.
        const clean = { ...offer, senderName: this.options.peerName(), fileName: safeTransferName(offer.fileName), mimeType: offer.mimeType.slice(0, 128) };
        const view: TransferView = { offer: clean, direction: "receive", status: "offered", bytes: 0, percent: 0 };
        this.incoming = { view, sink: null, queued: 0, chain: Promise.resolve() };
        this.publish(view);
      } else if (msg.t === "accept") {
        const item = this.outgoing;
        if (item?.view.offer.id !== msg.id || item.accepted || item.view.status !== "offered") return true;
        item.accepted = true;
        this.publish(item.view, { status: "transferring" });
        this.touch();
        void this.pump(item);
      } else if (msg.t === "ack") {
        const item = this.outgoing;
        const offset = msg.offset;
        if (!item || item.view.offer.id !== msg.id || !item.accepted || !active(item.view)) return true;
        if (!Number.isSafeInteger(offset) || (offset as number) <= item.view.bytes || (offset as number) > item.sent) {
          this.fail(msg.id, "Alıcı geçersiz yazım onayı gönderdi"); return true;
        }
        this.publish(item.view, { bytes: offset as number, percent: percent(offset as number, item.file.size) });
        this.touch();
        void this.pump(item);
      } else if (msg.t === "finish") {
        const item = this.incoming;
        if (item?.view.offer.id !== msg.id || !item.sink || item.view.status !== "transferring") return true;
        this.publish(item.view, { status: "saving" });
        item.chain = item.chain.then(async () => {
          if (item.view.status !== "saving" || !item.sink) return;
          if (item.view.bytes !== item.view.offer.fileSize) throw new Error("Dosya eksik; tamamlandı sayılmadı");
          const path = await item.sink.close();
          if (item.view.status !== "saving" || this.closed) return;
          this.publish(item.view, { status: "complete", percent: 100, path });
          this.control("complete", msg.id);
          this.touch();
        }).catch((cause) => this.fail(msg.id, errorText(cause)));
      } else if (msg.t === "complete") {
        const item = this.outgoing;
        if (item?.view.offer.id === msg.id && item.finishing && item.view.bytes === item.file.size && active(item.view)) {
          this.publish(item.view, { status: "complete", percent: 100 });
          this.outgoing = null;
          this.touch();
        }
      } else if (msg.t === "reject") {
        const item = this.outgoing;
        if (item?.view.offer.id === msg.id && item.view.status === "offered") {
          this.publish(item.view, { status: "rejected" });
          this.outgoing = null;
        }
      } else if (msg.t === "cancel" || msg.t === "error") {
        this.fail(msg.id, msg.t === "cancel" ? "Karşı taraf aktarımı iptal etti" : "Karşı tarafta dosya kaydı başarısız", msg.t === "cancel" ? "cancelled" : "error", false);
      }
    } catch (cause) { this.fail(msg.id, errorText(cause)); }
    return true;
  }

  /** Sıradaki dosya baytları: yalnız kabul edilen, henüz bitmemiş dosyaya yazılır. */
  handleBinary(chunk: ArrayBuffer): void {
    const item = this.incoming;
    if (!item?.sink || !["transferring", "saving"].includes(item.view.status)) return;
    if (!chunk.byteLength || chunk.byteLength > CHUNK_SIZE || item.queued + chunk.byteLength > TRANSFER_WINDOW ||
        item.view.bytes + item.queued + chunk.byteLength > item.view.offer.fileSize) {
      this.fail(item.view.offer.id, "Geçersiz dosya parçası veya alıcı pencere sınırı aşıldı"); return;
    }
    item.queued += chunk.byteLength;
    item.chain = item.chain.then(async () => {
      try {
        if (!item.sink || !["transferring", "saving"].includes(item.view.status)) return;
        const expected = Math.min(CHUNK_SIZE, item.view.offer.fileSize - item.view.bytes);
        if (chunk.byteLength !== expected) throw new Error("Dosya parça sırası/boyutu geçersiz");
        await item.sink.write(new Uint8Array(chunk));
        if (!active(item.view) || this.closed) return;
        const bytes = item.view.bytes + chunk.byteLength;
        this.publish(item.view, { bytes, percent: percent(bytes, item.view.offer.fileSize) });
        // Yalnız gerçek disk yazımı tamamlandığında kredi verilir.
        this.control("ack", item.view.offer.id, { offset: bytes });
        this.touch();
      } finally { item.queued -= chunk.byteLength; }
    }).catch((cause) => this.fail(item.view.offer.id, errorText(cause)));
  }

  private async writable(signal: AbortSignal): Promise<void> {
    const wire = this.options.wire;
    if (signal.aborted || this.closed || wire.readyState !== "open") throw new Error("Aktarım bağlantısı kapalı");
    if (wire.bufferedAmount <= BUFFER_LOW) return;
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => { wire.removeEventListener("bufferedamountlow", low); wire.removeEventListener("close", close); signal.removeEventListener("abort", close); };
      const low: EventListener = () => { if (wire.bufferedAmount <= BUFFER_LOW) { cleanup(); resolve(); } };
      const close: EventListener = () => { cleanup(); reject(new Error("Aktarım kesildi")); };
      wire.addEventListener("bufferedamountlow", low); wire.addEventListener("close", close); signal.addEventListener("abort", close, { once: true });
      if (signal.aborted || wire.readyState !== "open") close(new Event("close")); else low(new Event("bufferedamountlow"));
    });
  }

  private async pump(item: Outgoing): Promise<void> {
    if (item.pumping || !item.accepted || !active(item.view) || this.closed) return;
    item.pumping = true;
    try {
      while (active(item.view) && item.sent < item.file.size && item.sent - item.view.bytes < TRANSFER_WINDOW) {
        await this.writable(item.abort.signal);
        if (!active(item.view) || this.closed) return;
        const chunk = await item.file.slice(item.sent, item.sent + CHUNK_SIZE).arrayBuffer();
        if (!active(item.view) || this.closed) return;
        const expected = Math.min(CHUNK_SIZE, item.file.size - item.sent);
        if (chunk.byteLength !== expected) throw new Error("Kaynak dosya aktarım sırasında değişti");
        this.options.wire.send(chunk);
        item.sent += chunk.byteLength;
      }
      if (active(item.view) && item.sent === item.file.size && item.view.bytes === item.file.size && !item.finishing) {
        item.finishing = true;
        this.publish(item.view, { status: "saving" });
        this.control("finish", item.view.offer.id);
      }
    } catch (cause) { this.fail(item.view.offer.id, errorText(cause)); }
    finally { item.pumping = false; }
  }

  private fail(id: string, error: string, status: "error" | "cancelled" = "error", notify = true) {
    for (const item of [this.outgoing, this.incoming]) {
      if (!item || item.view.offer.id !== id || !active(item.view)) continue;
      this.publish(item.view, { status, error });
      if ("abort" in item) { item.abort.abort(); this.outgoing = null; }
      else if (item.sink) {
        // Bekleyen write bittikten sonra sil; yarım dosya yeniden oluşmasın.
        const sink = item.sink;
        void item.chain.finally(() => sink.abort()).catch(() => {});
      }
      if (notify) { try { this.control(status === "cancelled" ? "cancel" : "error", id); } catch { /* kopuk bağlantı */ } }
    }
    this.touch();
  }
  close(): void {
    this.closed = true;
    for (const item of [this.outgoing, this.incoming]) if (item) this.fail(item.view.offer.id, "Bağlantı kapandı", "cancelled", false);
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
