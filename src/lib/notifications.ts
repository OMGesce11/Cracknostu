/**
 * Arka Plan Web Bildirim Merkezi.
 *
 * Kullanıcının izin verdiği siteler sekme kapatılsa bile arka planda
 * izlenmeye devam eder; gelen bildirimler hem masaüstü bildirimi olarak
 * hem de Cracknostu Bildirim Merkezi listesinde saklanır.
 */

export type WebNotificationItem = {
  id: string;
  origin: string;
  title: string;
  body: string;
  timestamp: number;
  read: boolean;
};

const ALLOWED_KEY = "cracknostu.notifications.allowed.v1";
const INBOX_KEY = "cracknostu.notifications.inbox.v1";

export function loadAllowedNotificationOrigins(): string[] {
  try {
    const raw = window.localStorage.getItem(ALLOWED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function allowNotificationOrigin(origin: string): string[] {
  const current = loadAllowedNotificationOrigins();
  if (current.includes(origin)) return current;
  const next = [origin, ...current].slice(0, 64);
  try {
    window.localStorage.setItem(ALLOWED_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function loadNotificationInbox(): WebNotificationItem[] {
  try {
    const raw = window.localStorage.getItem(INBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function pushWebNotification(
  origin: string,
  title: string,
  body: string,
): WebNotificationItem[] {
  const item: WebNotificationItem = {
    id: `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    origin,
    title: title.slice(0, 120),
    body: body.slice(0, 300),
    timestamp: Date.now(),
    read: false,
  };
  const next = [item, ...loadNotificationInbox()].slice(0, 50);
  try {
    window.localStorage.setItem(INBOX_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    try {
      new Notification(item.title, { body: item.body });
    } catch {
      /* ignore */
    }
  }
  return next;
}

export function markAllNotificationsRead(): WebNotificationItem[] {
  const next = loadNotificationInbox().map((item) => ({ ...item, read: true }));
  try {
    window.localStorage.setItem(INBOX_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}
