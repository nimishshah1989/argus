import { useRef, useState } from 'react';
import type { Dashboard, DashboardCreate, DashboardItem, DashboardUpdate } from '@uptimo/shared';
import type { GridSize, WidgetKind } from '@uptimo/domain/widgets';
import { addCard, moveCard, removeCard, reshapeCard, resizeCard, scopeCard } from './layout.js';

/** What the screen asks the server to do; the page gives the real calls, a test or the gallery its own. */
export type DashboardActions = {
  create: (body: DashboardCreate) => Promise<Dashboard>;
  save: (id: string, body: DashboardUpdate) => Promise<Dashboard>;
  remove: (id: string) => Promise<unknown>;
  reset: (id: string) => Promise<Dashboard>;
  saveRole: (role: string, items: DashboardItem[]) => Promise<Dashboard>;
  resetRole: (role: string) => Promise<Dashboard>;
  /** Read the dashboards again, then show the one with this key (`role`, or an id). */
  reload: (show?: string) => void;
  select: (key: string) => void;
};

/** A dashboard being changed: nothing reaches the server until Save. `copy`: Save makes a new dashboard of the person's. */
export type Draft = { name: string; items: DashboardItem[]; copy: boolean };
export type Panel =
  { type: 'catalogue' } | { type: 'card'; at: number } | { type: 'manage' } | null;
export type Status = 'idle' | 'busy' | 'saved' | 'failed';

type Change = (next: (items: DashboardItem[]) => DashboardItem[]) => void;

/** The edits a draft takes, each a pure step of `layout.ts`. */
const editsOf = (change: Change, setPanel: (panel: Panel) => void) => ({
  move: (at: number, to: { x: number; y: number }) => change((items) => moveCard(items, at, to)),
  resize: (at: number, size: GridSize) => change((items) => resizeCard(items, at, size)),
  add: (widget: string, shape: WidgetKind) => change((items) => addCard(items, widget, shape)),
  remove: (at: number) => {
    setPanel(null);
    change((items) => removeCard(items, at));
  },
  reshape: (at: number, shape: WidgetKind) => change((items) => reshapeCard(items, at, shape)),
  scope: (at: number, key: string, value: string | number | null) =>
    change((items) => scopeCard(items, at, key, value)),
});

/** The editing state of one dashboard: its draft, the open side panel, and what the last save did. */
export function useBoard(shown: Dashboard | null, actions: DashboardActions) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [said, setSaid] = useState('');
  // A drag is measured against the layout it began with, so the cards it pushed aside come back when it moves on.
  const before = useRef<DashboardItem[] | null>(null);
  const change: Change = (next) =>
    setDraft((now) => (now ? { ...now, items: next(before.current ?? now.items) } : now));

  /** Runs one write (`stay` keeps the side panel open): busy while it is sent, then the dashboards are read again; a refusal leaves the draft in place. */
  const send = async (work: () => Promise<Dashboard | null>, done: string, stay = false) => {
    setStatus('busy');
    try {
      const saved = await work();
      setDraft(null);
      // Sharing is ticked role by role: its panel stays open; every other write is done when it is sent.
      if (!stay) setPanel(null);
      setStatus('saved');
      setSaid(done);
      actions.reload(
        saved === null ? undefined : saved.owner === 'role' ? 'role' : (saved.id ?? 'role'),
      );
    } catch {
      setStatus('failed');
    }
  };

  return {
    draft,
    panel,
    status,
    said,
    setPanel,
    send,
    begin: (name: string) => {
      if (!shown) return;
      setStatus('idle');
      setDraft({
        name: shown.editable ? shown.name : name,
        items: [...shown.items],
        copy: !shown.editable,
      });
    },
    beginNew: (name: string) => {
      setStatus('idle');
      setDraft({ name, items: [], copy: true });
      setPanel({ type: 'catalogue' });
    },
    cancel: () => {
      setDraft(null);
      setPanel(null);
      setStatus('idle');
    },
    rename: (name: string) => setDraft((now) => (now ? { ...now, name } : now)),
    gesture: (phase: 'start' | 'end') => {
      before.current = phase === 'start' ? (draft?.items ?? null) : null;
    },
    ...editsOf(change, setPanel),
  };
}

export type Board = ReturnType<typeof useBoard>;
