import { useEffect, useState } from 'react';
import type { Shift } from './api.js';
import { anyKeptReport } from './faces/floor/kept-report.js';

/**
 * People are handing over around a shift's start and end, so an update prompt waits this many minutes
 * either side. A product number: 15 is a default for Nimish to confirm.
 */
const CHANGEOVER_MIN = 15;
const DAY_MIN = 1440;

function minuteOfDay(value: string): number {
  const [hours = 0, minutes = 0] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

/** The plant's clock, in minutes since its midnight (the plant's time zone, not the phone's). */
function plantMinute(now: Date, timeZone?: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return part('hour') * 60 + part('minute');
}

/** True within 15 minutes of any shift start or end, wrapping past midnight. */
export function inChangeover(now: Date, shifts: Shift[], timeZone?: string): boolean {
  // No shifts, no changeover: skip the clock (a date formatter per call, on every render of every page).
  if (shifts.length === 0) return false;
  const minute = plantMinute(now, timeZone);
  return shifts
    .flatMap((shift) => [shift.starts_at, shift.ends_at])
    .some((edge) => {
      const gap = Math.abs(minute - minuteOfDay(edge));
      return Math.min(gap, DAY_MIN - gap) <= CHANGEOVER_MIN;
    });
}

/** Asks the waiting worker to take over; the page reloads when it does (`controllerchange`). */
export function applyUpdate(registration: ServiceWorkerRegistration): void {
  // Another tab may already have let the new version take over: then only this page is left to load it.
  if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  else window.location.reload();
}

/**
 * The `controllerchange` handler: reloads once when an update takes over. The first install also takes control of
 * the open page (`clients.claim()`), a few seconds after a first visit; that is not an update, and reloading then
 * threw away whatever the person was doing, such as a voice note being recorded. So a page that had no worker when
 * it loaded only notes that it has one now. `quiet()` is true when the page itself let a worker of its own version
 * take over (see `useWaitingUpdate`): nothing changes for the page, so nothing reloads.
 */
export function reloadOnUpdate(
  hadWorker: boolean,
  reload: () => void,
  quiet: () => boolean = () => false,
): () => void {
  let controlled = hadWorker;
  let reloading = false;
  return () => {
    if (!controlled) {
      controlled = true;
      return;
    }
    if (reloading || quiet()) return;
    reloading = true;
    reload();
  };
}

/** The page's own script, as the worker's precache list names it (`assets/index-<hash>.js`). */
export function pageEntry(doc: Pick<Document, 'querySelector'>): string {
  const src = doc.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? '';
  try {
    return new URL(src).pathname.replace(/^\//, '');
  } catch {
    return '';
  }
}

interface AskableWorker {
  postMessage(message: unknown, transfer: Transferable[]): void;
}

/** What the running worker answered about the page's own script. */
export type Holds = 'yes' | 'no' | 'silent' | 'unknown';

/**
 * Asks the running worker (the page's controller, which a message wakes) whether its precache holds the page's own
 * script. "yes": the page is the running worker's version, so a waiting worker is newer and waits for the banner.
 * "no": the page came from the network after a release and is already the new version. "silent": a worker built
 * before this question existed, so the page, which asks it, is newer. "unknown": nothing to ask (no worker, no
 * script name), so nothing is assumed.
 */
export function controllerHolds(
  controller: { postMessage?: unknown } | null,
  entry: string,
  timeoutMs = 3000,
): Promise<Holds> {
  if (!entry || typeof controller?.postMessage !== 'function') return Promise.resolve('unknown');
  const worker = controller as AskableWorker;
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve('silent'), timeoutMs);
    channel.port1.onmessage = (event: MessageEvent) => {
      clearTimeout(timer);
      resolve(event.data === true ? 'yes' : 'no');
    };
    worker.postMessage({ type: 'HAS_ENTRY', entry }, [channel.port2]);
  });
}

/** The page is already newer than the running worker: the waiting one can take over with no reload. */
export const pageIsNewer = (holds: Holds): boolean => holds === 'no' || holds === 'silent';

/** Away from the app this long, coming back counts as opening it again: a waiting update is applied then. */
export const RESUME_AFTER_MS = 10 * 60_000;

export interface PageState {
  /** A floor report is kept on the phone, not yet sent. */
  keptReport: boolean;
  /** Something was typed on the page now showing. */
  typedHere: boolean;
  /** A sheet or dialog is open (a voice note, a form, a confirmation). */
  dialogOpen: boolean;
}

/** Someone is in the middle of something: never reload under them. */
export function busy(state: PageState): boolean {
  return state.keptReport || state.typedHere || state.dialogOpen;
}

/** Coming back to the app after `RESUME_AFTER_MS` with nothing in hand picks up a waiting update by itself. */
export function updateOnResume(awayMs: number, state: PageState): boolean {
  return awayMs >= RESUME_AFTER_MS && !busy(state);
}

/** The page as it is now: the inputs for `busy`. `typedOn` is the address the last typing happened on. */
function pageState(typedOn: string | null): PageState {
  return {
    keptReport: anyKeptReport(Date.now()),
    typedHere: typedOn === window.location.href,
    dialogOpen: document.querySelector('dialog[open], [aria-modal="true"]') !== null,
  };
}

/**
 * A waiting worker takes over at once, quietly, when the page is already newer than the running one (`quiet` runs first, so the reload that
 * follows a takeover is skipped); any other waits for the banner (`show`).
 */
function settleWaiting(
  registration: ServiceWorkerRegistration,
  entry: string,
  on: { quiet: () => void; show: () => void },
): void {
  const worker = registration.waiting;
  if (!worker || !navigator.serviceWorker.controller) return;
  void controllerHolds(navigator.serviceWorker.controller, entry).then((holds) => {
    if (registration.waiting !== worker) return;
    if (!pageIsNewer(holds)) return on.show();
    on.quiet();
    worker.postMessage({ type: 'SKIP_WAITING' });
  });
}

/** Checks the worker that waits now, and each new one once it has installed. */
function watchRegistration(check: (registration: ServiceWorkerRegistration) => void): void {
  void navigator.serviceWorker.getRegistration().then((registration) => {
    if (!registration) return;
    const follow = () =>
      registration.installing?.addEventListener('statechange', () => check(registration));
    check(registration);
    // One may already be installing when the page starts (a reload right after a release): follow it too.
    follow();
    registration.addEventListener('updatefound', follow);
  });
}

/**
 * The registration whose new version is installed and waiting, if any, for the banner. A first install has no
 * controller and activates by itself, so only an update to a running app counts. A waiting worker of the page's own
 * version (after a reload or a fresh start) takes over quietly and is never shown. A tab that stays open keeps the
 * banner, and picks the update up by itself when someone comes back to it after a while with nothing in hand.
 */
export function useWaitingUpdate(): ServiceWorkerRegistration | null {
  const [waiting, setWaiting] = useState<ServiceWorkerRegistration | null>(null);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let quietSwap = false;
    let typedOn: string | null = null;
    let hiddenAt: number | null = null;
    let current: ServiceWorkerRegistration | null = null;
    // A takeover this tab did not ask for (another tab reloaded into the new version) reloads this tab too, unless
    // someone is in the middle of something here: then the banner offers it and nothing is lost.
    const reload = reloadOnUpdate(
      navigator.serviceWorker.controller !== null,
      () => {
        if (!busy(pageState(typedOn))) return window.location.reload();
        void navigator.serviceWorker.getRegistration().then((registration) => {
          current = registration ?? null;
          setWaiting(current);
        });
      },
      () => quietSwap,
    );
    const entry = pageEntry(document);
    const check = (registration: ServiceWorkerRegistration) =>
      settleWaiting(registration, entry, {
        quiet: () => {
          quietSwap = true;
        },
        show: () => {
          current = registration;
          setWaiting(registration);
        },
      });
    const onInput = () => {
      typedOn = window.location.href;
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (current && updateOnResume(away, pageState(typedOn))) {
        applyUpdate(current);
        return;
      }
      // Back in the app: look for a release made while it was in the background.
      void navigator.serviceWorker.getRegistration().then((registration) => registration?.update());
    };
    watchRegistration(check);
    navigator.serviceWorker.addEventListener('controllerchange', reload);
    document.addEventListener('input', onInput, true);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', reload);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  return waiting;
}
