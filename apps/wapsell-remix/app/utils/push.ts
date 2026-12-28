/**
 * E3 — subscribes this browser to push (new messages with Wapsell closed). Browser only; needs
 * notification permission already granted. Quiet: any failure leaves the in-page alerts (E2).
 */
const SETTINGS = '/panel/mensajes/avisos';

/** Paquete 1 F1 — the customer's own door, per store. */
export const storePushSettings = (slug: string) => `/tienda/${encodeURIComponent(slug)}/chat/avisos`;

/** Owner 2026-12-28 — the buyer's door from «Chat»: one «Activar avisos» for all their stores. */
export const BUYER_PUSH_SETTINGS = '/chats/avisos';
/** The team's door (panel). */
export const TEAM_PUSH_SETTINGS = SETTINGS;

/** Told to every screen that shows the avisos' state once they change. */
export const ALERTS_CHANGED = 'wapsell:avisos';
/** This browser was already offered the avisos (answered, or «Ahora no»): never by itself again. */
const ASKED = 'wapsell.avisos.ofrecidos';

/**
 * Owner 2026-12-28 — what to offer, «al primer uso»: a card the first time (`banner`), then
 * only a small button (`button`); nothing once allowed or blocked, or where push cannot work.
 */
export function alertsOffer(state: {
  supported: boolean;
  permission: NotificationPermission;
  asked: boolean;
}): 'banner' | 'button' | null {
  if (!state.supported || state.permission !== 'default') return null;
  return state.asked ? 'button' : 'banner';
}

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Notification !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function alreadyOffered(): boolean {
  try {
    return window.localStorage.getItem(ASKED) !== null;
  } catch {
    return false;
  }
}

export function markOffered(): void {
  try {
    window.localStorage.setItem(ASKED, new Date().toISOString());
  } catch {
    // Private mode: it may be offered again; harmless.
  }
}

/** The offer for this browser right now (client only). */
export function currentAlertsOffer() {
  const supported = pushSupported();
  return alertsOffer({
    supported,
    permission: supported ? Notification.permission : 'denied',
    asked: supported && alreadyOffered(),
  });
}

/**
 * Owner 2026-12-28 — asks the browser and, if allowed, subscribes. Call it from a tap or a
 * send: browsers only show their question after one. Never asks twice by itself.
 */
export async function askForAlerts(settingsUrl: string): Promise<boolean> {
  if (!pushSupported()) return false;
  markOffered();
  let answer: NotificationPermission = Notification.permission;
  try {
    if (answer === 'default') answer = await Notification.requestPermission();
  } catch {
    answer = 'default';
  }
  const ok = answer === 'granted' ? await ensurePushSubscription(settingsUrl) : false;
  window.dispatchEvent(new Event(ALERTS_CHANGED));
  return ok;
}

/** The VAPID public key (base64url) as the bytes PushManager wants. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export async function ensurePushSubscription(settingsUrl: string = SETTINGS): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return false;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
    const settings = (await (await fetch(settingsUrl, { credentials: 'same-origin' })).json()) as {
      enabled: boolean;
      publicKey: string | null;
    };
    if (!settings.enabled || !settings.publicKey) return false;
    const registration = await navigator.serviceWorker.register('/sw.js');
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(settings.publicKey) }));
    const response = await fetch(settingsUrl, {
      method: 'POST',
      credentials: 'same-origin',
      body: JSON.stringify(subscription.toJSON()),
    });
    return response.ok;
  } catch {
    return false;
  }
}
