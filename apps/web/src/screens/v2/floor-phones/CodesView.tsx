import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { FLOOR_CODE_KINDS, type FloorCodeKind } from '@uptimo/shared';
import { getCodes, SCREEN_TOKEN_KEY } from './api.js';
import { Qr } from './qr.js';
import './floor-phones.css';

/** Keeps the gate screen awake while the page is open, where the browser allows it. */
function useWakeLock(): void {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock
      ?.request('screen')
      .then((l) => (lock = l))
      .catch(() => undefined);
    return () => void lock?.release();
  }, []);
}

/** S80: the full-screen code at the gate, signed in as a code-screen-only device; red when Uptimo can't be reached. */
export function CodesView() {
  const { t } = useTranslation();
  const [kind, setKind] = useState<FloorCodeKind>('entry');
  const token = localStorage.getItem(SCREEN_TOKEN_KEY);
  useWakeLock();
  const codes = useQuery({
    queryKey: ['floor-codes', token],
    queryFn: () => getCodes(token ?? ''),
    enabled: !!token,
    refetchInterval: (q) =>
      q.state.data === 'unlinked'
        ? false
        : Math.max(2, Math.min(30, (q.state.data?.changesIn ?? 5) + 1)) * 1000,
    retry: true,
  });
  if (!token || codes.data === 'unlinked')
    return (
      <main className="v2-fp-codes" data-offline="">
        <p>{t('fphone.codes.unlinked')}</p>
      </main>
    );
  const now = codes.data;
  const offline = codes.isError || (codes.isFetched && !now);
  return (
    <main className="v2-fp-codes" data-offline={offline ? '' : undefined}>
      <div className="v2-fp-actions" role="tablist">
        {FLOOR_CODE_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={k === kind}
            className={k === kind ? 'v2-btn v2-btn-primary' : 'v2-btn v2-btn-ghost'}
            onClick={() => setKind(k)}
          >
            {t(`fphone.codes.${k}`)}
          </button>
        ))}
      </div>
      <h1>{t(`fphone.codes.${kind}.title`)}</h1>
      {now ? <Qr big text={now[kind]} label={t('fphone.codes.qr', { text: now.label })} /> : null}
      <p>{offline ? t('fphone.codes.offline') : t('fphone.codes.changes')}</p>
      {now ? <p>{now.label}</p> : null}
    </main>
  );
}
