import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { yearsFrom } from '../../analytics-figures.js';
import { ApiError } from '../../data/index.js';
import type { LoadState, Loaded } from '../../ui/v2/screen-states.js';
import { LiveOffline, NotComputed } from './figures/live-error.js';

/**
 * The one seam between v2 screens and their data. Every screen is a key here, with the params it is asked for and
 * the model its View draws. A screen adds its key from its own folder, `screens/v2/<name>/register.ts` (declaration
 * merging plus one `screen` entry), so a new screen edits no shared file. Today each provider returns the screen's
 * fixture; the API adapter replaces a key's provider and no View changes.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by each screen's register.ts
export interface Screens {}
export type ScreenKey = keyof Screens;
export type ScreenParams<K extends ScreenKey> = Screens[K]['params'];
export type ScreenModel<K extends ScreenKey> = Screens[K]['model'];

/** What a provider may reach: the app's query client, so a live provider fills and reads the cache the v1 screens use. */
export type ProviderContext = { client?: QueryClient };

/** Fetches a screen's model: null when there is nothing to show; a rejected promise is an error. */
export type Provider<K extends ScreenKey> = (
  params: ScreenParams<K>,
  ctx: ProviderContext,
) => Promise<ScreenModel<K> | null>;

/**
 * What a screen's `register.ts` exports as `screen`: its key, the provider the app runs, and, for a screen that is
 * fed from the server, the `frozen` provider the gallery and the tests run in its place (the frozen answer key).
 */
export interface ScreenEntry<K extends ScreenKey> {
  key: K;
  provider: Provider<K>;
  frozen?: Provider<K> | undefined;
}

type Registered = Record<string, { screen: { key: string; provider: unknown; frozen?: unknown } }>;

/** The providers by key, from the register modules found; two screens claiming one key is a mistake worth a crash. */
export function providersOf(modules: Registered): Record<string, unknown> {
  const found: Record<string, unknown> = {};
  for (const [path, { screen }] of Object.entries(modules)) {
    if (Object.hasOwn(found, screen.key))
      throw new Error(`${path}: screen key ${screen.key} is taken`);
    found[screen.key] = screen.provider;
  }
  return found;
}

/** The frozen providers by key: only the screens that have one. */
export function frozenOf(modules: Registered): Record<string, unknown> {
  return Object.fromEntries(
    Object.values(modules).flatMap(({ screen }) =>
      screen.frozen === undefined ? [] : [[screen.key, screen.frozen]],
    ),
  );
}

const MODULES = import.meta.glob<Registered[string]>('./*/register.ts', { eager: true });
export const PROVIDERS = providersOf(MODULES);
export const FROZEN = frozenOf(MODULES);

/** Where a screen's data comes from: the server (the app) or the frozen answer key (the gallery's root says so). */
export type Source = 'live' | 'frozen';
export const SourceContext = createContext<Source>('live');

/** The state a failed load shows: a refusal, a lost connection, a figure not computed yet, a missing thing (v1's "empty"), or a plain error. */
export function stateOfError(error: unknown): LoadState {
  if (error instanceof LiveOffline) return 'offline';
  if (error instanceof NotComputed) return 'notComputed';
  if (error instanceof ApiError) {
    if (error.status === 403 || error.code === 'forbidden') return 'refused';
    return error.code === 'not_found' ? 'empty' : 'error';
  }
  return 'error';
}

/** One load, as the state a screen shows: ready with its model, empty, offline, refused or error. */
export async function load<K extends ScreenKey>(
  provider: Provider<K>,
  params: ScreenParams<K>,
  ctx: ProviderContext = {},
): Promise<{ state: LoadState; model?: ScreenModel<K> }> {
  try {
    const model = await provider(params, ctx);
    return model === null ? { state: 'empty' } : { state: 'ready', model };
  } catch (error) {
    return { state: stateOfError(error) };
  }
}

/** How often an open screen reads its data again, as the app's other queries do (`main.tsx`): a ticket raised on the floor shows within a minute. */
export const REFRESH_MS = 30_000;

/**
 * A screen's model and where it stands. `provider` defaults to the registry's (the frozen one inside the gallery, when
 * the screen has one); a preview or a test may pass its own, inline or not: the latest one is used, and only the key,
 * the params or `retry` start a new load.
 *
 * A live screen stays live: every `REFRESH_MS` while the tab is visible, and as soon as the tab comes back, it loads
 * again in the background. The page keeps what it shows until the new answer is in, swaps it only when it differs, and
 * keeps it when a background read fails (the next one tries again). The frozen gallery never refreshes.
 */
export function useScreenModel<K extends ScreenKey>(
  key: K,
  params: ScreenParams<K>,
  given?: Provider<K>,
): Loaded<ScreenModel<K>> {
  const source = useContext(SourceContext);
  const client = useContext(QueryClientContext);
  const provider =
    given ??
    ((source === 'frozen' ? FROZEN[key] : undefined) as Provider<K> | undefined) ??
    (PROVIDERS[key] as Provider<K>);
  const [result, setResult] = useState<{ state: LoadState; model?: ScreenModel<K> }>({
    state: 'loading',
  });
  const [attempt, setAttempt] = useState(0);
  // A new year choice in the address (ADR 0063) loads again: the live reads take the years from it.
  const years = yearsFrom(useLocation().search);
  const asked = JSON.stringify(params);
  const latest = useRef(provider);
  latest.current = provider;
  useEffect(() => {
    setResult({ state: 'loading' });
    const once = () => load(latest.current, JSON.parse(asked) as ScreenParams<K>, { client });
    // The frozen gallery and a test's own provider load once; a live screen keeps itself fresh.
    const refreshes = source !== 'frozen' && given === undefined;
    return keepFresh(once, setResult, refreshes ? globalThis.document : undefined);
    // `given` only matters as present or not: an inline preview provider must not restart the load on every render.
  }, [key, asked, attempt, client, years, source, given === undefined]);
  return { ...result, retry: () => setAttempt((a) => a + 1) };
}

/** The part of the page's document `keepFresh` watches: whether the tab is visible, and when that changes. */
export type Visibility = Pick<
  Document,
  'visibilityState' | 'addEventListener' | 'removeEventListener'
>;

/**
 * Loads once and shows the answer, then (given a document) loads again every `REFRESH_MS` while the tab is visible and
 * as soon as it comes back. A background answer is shown only when it is ready or empty and differs from the one on
 * screen; a failed background read changes nothing, and a page that first failed heals on the next good read. Returns
 * the stop to call when the screen goes.
 */
export function keepFresh<M>(
  once: () => Promise<{ state: LoadState; model?: M }>,
  show: (r: { state: LoadState; model?: M }) => void,
  doc?: Visibility,
  every = REFRESH_MS,
): () => void {
  let live = true;
  let shown = '';
  let busy = false;
  void once().then((r) => {
    if (!live) return;
    shown = sameAs(r);
    show(r);
  });
  if (!doc) return () => void (live = false);
  const refresh = () => {
    if (busy || doc.visibilityState === 'hidden') return;
    busy = true;
    void once()
      .then((r) => {
        if (!live || (r.state !== 'ready' && r.state !== 'empty')) return;
        const next = sameAs(r);
        if (next === shown) return;
        shown = next;
        show(r);
      })
      .finally(() => (busy = false));
  };
  const onVisible = () => {
    if (doc.visibilityState === 'visible') refresh();
  };
  const timer = setInterval(refresh, every);
  doc.addEventListener('visibilitychange', onVisible);
  return () => {
    live = false;
    clearInterval(timer);
    doc.removeEventListener('visibilitychange', onVisible);
  };
}

/** A load's answer as text, to tell a changed answer from the same one read again. */
function sameAs(r: { state: LoadState; model?: unknown }): string {
  try {
    return `${r.state}:${JSON.stringify(r.model) ?? ''}`;
  } catch {
    return `${r.state}:${Math.random()}`;
  }
}
