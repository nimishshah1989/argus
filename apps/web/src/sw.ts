/**
 * Custom service worker (SPEC 1.8/1.9): precaches the app shell from the injected
 * `self.__WB_MANIFEST`, keeps the offline navigation fallback and the `/api` passthrough of the
 * generateSW build, and shows a web push and opens its ticket on tap.
 *
 * Built by vite-plugin-pwa in `injectManifest` mode (`rollupFormat: 'iife'`), so the output is a
 * classic service worker script; registration stays in main.tsx (`/sw.js`).
 */

import { PRODUCT_NAME } from '@uptimo/shared/product';

declare global {
  interface Window {
    __WB_MANIFEST?: { url: string; revision?: string | null }[];
  }
}

interface SwEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SwFetchEvent extends SwEvent {
  request: Request;
  respondWith(response: Promise<Response>): void;
}

interface SwMessageEvent extends SwEvent {
  data?: { type?: string; entry?: string };
  /** A reply channel, when the page asks a question (`HAS_ENTRY`). */
  ports?: readonly { postMessage(message: unknown): void }[];
  /** The page that sent the message; only this site's own pages may steer the worker. */
  source?: { url?: string } | null;
}

interface SwPushEvent extends SwEvent {
  data: { json(): unknown } | null;
}

interface SwNotification {
  close(): void;
  data?: { ticketId?: string; kind?: string };
}

interface SwNotificationEvent extends SwEvent {
  notification: SwNotification;
}

interface SwClient {
  url: string;
  focus(): Promise<unknown>;
  navigate(url: string): Promise<unknown>;
}

interface SwGlobal {
  location: Location;
  registration: {
    showNotification(title: string, options: NotificationOptions): Promise<void>;
  };
  clients: {
    claim(): Promise<void>;
    matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<SwClient[]>;
    openWindow(url: string): Promise<unknown>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', handler: (event: SwEvent) => void): void;
  addEventListener(type: 'fetch', handler: (event: SwFetchEvent) => void): void;
  addEventListener(type: 'message', handler: (event: SwEvent) => void): void;
  addEventListener(type: 'push', handler: (event: SwPushEvent) => void): void;
  addEventListener(type: 'notificationclick', handler: (event: SwNotificationEvent) => void): void;
}

const worker = self as unknown as SwGlobal;
const CACHE = 'uptimo-shell-v1';

const SHELL: string[] = (self.__WB_MANIFEST ?? []).map((entry) => entry.url);

worker.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});

/** An update waits until a person (or the idle TV) asks for it, so it never lands mid-handover. */
worker.addEventListener('message', (event) => {
  const message = event as SwMessageEvent;
  if (!fromThisSite(message.source?.url)) return;
  if (message.data?.type === 'SKIP_WAITING') void worker.skipWaiting();
  // "Is my page's own script one of yours?", asked of the running worker. No means the page came from the network
  // after a release and is newer than this worker, so the waiting one can take over without a reload.
  if (message.data?.type === 'HAS_ENTRY') {
    message.ports?.[0]?.postMessage(SHELL.includes(message.data.entry ?? ''));
  }
});

function fromThisSite(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return new URL(url).origin === self.location.origin;
  } catch {
    return false;
  }
}

worker.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => worker.clients.claim()),
  );
});

worker.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match('/index.html').then((cached) => cached ?? Response.error()),
      ),
    );
    return;
  }
  event.respondWith(caches.match(request).then((cached) => cached ?? fetch(request)));
});

interface PushPayload {
  title?: string;
  body?: string;
  ticketId?: string;
  kind?: string;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function parsePush(data: SwPushEvent['data']): PushPayload {
  if (!data) return {};
  try {
    const raw = data.json();
    if (typeof raw !== 'object' || raw === null) return {};
    const payload = raw as Record<string, unknown>;
    return {
      title: text(payload.title),
      body: text(payload.body),
      ticketId: text(payload.ticketId),
      kind: text(payload.kind),
    };
  } catch {
    return {};
  }
}

/** Not in every browser's NotificationOptions type yet; a browser without them ignores them. */
const EMERGENCY_OPTIONS = {
  requireInteraction: true,
  renotify: true,
  tag: 'uptimo-emergency',
  vibrate: [800, 200, 800, 200, 800, 200, 800],
} as NotificationOptions;

worker.addEventListener('push', (event) => {
  const payload = parsePush(event.data);
  event.waitUntil(
    worker.registration.showNotification(payload.title ?? PRODUCT_NAME, {
      body: payload.body ?? 'A ticket changed.',
      icon: '/uptimo-icon-192.png',
      // Android draws the badge as a one-colour shape, so it is the white mark on a clear background.
      badge: '/uptimo-badge-96.png',
      data: { ticketId: payload.ticketId, kind: payload.kind },
      // ADR 0185: an emergency stays on screen until tapped, buzzes long, and a new round buzzes again.
      ...(payload.kind?.startsWith('emergency.') ? EMERGENCY_OPTIONS : {}),
    }),
  );
});

/**
 * Where a tap goes: an emergency opens its alert, a chat push Chat (ADR 0155), leave My requests (what waits for the
 * signer, or the person's own list; a Floor login is sent on to the Floor's page), a ticket push its ticket, anything
 * else the desk.
 */
const LEAVE_TAPS: Record<string, string> = {
  'leave.waiting': '/desk/requests?show=waiting',
  'leave.decided': '/desk/requests',
};

function tapUrl(data: { ticketId?: string; kind?: string } | undefined): string {
  const leave = data?.kind ? LEAVE_TAPS[data.kind] : undefined;
  if (leave) return new URL(leave, self.location.origin).href;
  const path = data?.kind?.startsWith('emergency.')
    ? '/emergency/alert'
    : data?.kind?.startsWith('chat.')
      ? '/chat'
      : data?.ticketId
        ? `/desk/${data.ticketId}`
        : '/desk';
  return new URL(path, self.location.origin).href;
}

async function openTicket(url: string): Promise<void> {
  const windows = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const existing = windows.find((client) => client.url.startsWith(self.location.origin));
  if (existing) {
    await existing.focus();
    await existing.navigate(url).catch(() => undefined);
    return;
  }
  await worker.clients.openWindow(url);
}

worker.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openTicket(tapUrl(event.notification.data)));
});

export {};
