import { useContext, useEffect, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSyncStatus, type SyncId } from '../../data/index.js';
import type { IconName } from './icons.js';
import { KeyPill, type PillTone } from './key-pill.js';

const PILL: Record<SyncId, { tone: PillTone; icon: IconName }> = {
  online: { tone: 'neutral', icon: 'check' },
  offline: { tone: 'risk', icon: 'pause' },
  sending: { tone: 'plan', icon: 'clock' },
  draft: { tone: 'risk', icon: 'alert' },
};

/**
 * Whether this device is online, sending what it queued, or holding a draft, as a v2 pill. The live region stays so a
 * change is announced.
 */
export function SyncStatus() {
  const { t } = useTranslation();
  const id = useSyncStatus();
  const { tone, icon } = PILL[id];
  return (
    <span role="status" data-testid="sync-status" data-status={`sync.${id}`}>
      <KeyPill text={t(`status.sync.${id}`)} tone={tone} icon={icon} />
    </span>
  );
}

/** How long ago, in the words the stamp prints: just now, whole minutes, then whole hours. */
export function ageOf(ms: number): { key: string; n?: number } {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return { key: 'fresh.now' };
  if (minutes < 60) return { key: 'fresh.minutes', n: minutes };
  return { key: 'fresh.hours', n: Math.floor(minutes / 60) };
}

const TICK_MS = 30_000;

/**
 * One quiet "Updated 2 min ago" for the page: the newest answer any query on it has received. It re-reads every 30
 * seconds, so the reader can tell a live page from a stale one at a glance. Draws nothing until a query has answered.
 */
export function FreshStamp() {
  const { t } = useTranslation();
  // Read the context directly: a header drawn with no query client around it (a test, a static page) just shows no stamp.
  const client = useContext(QueryClientContext);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(id);
  }, []);
  const latest = client
    ? Math.max(
        0,
        ...client
          .getQueryCache()
          .getAll()
          // Only what a mounted screen is reading: a page left behind does not make this one look fresh.
          .filter((q) => q.getObserversCount() > 0)
          .map((q) => q.state.dataUpdatedAt),
      )
    : 0;
  if (latest === 0) return null;
  const { key, n } = ageOf(now - latest);
  return (
    <span className="v2-fresh" data-testid="fresh-stamp">
      {t(key, { n })}
    </span>
  );
}
