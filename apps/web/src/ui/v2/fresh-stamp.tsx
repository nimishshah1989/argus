import { useContext, useEffect, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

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
