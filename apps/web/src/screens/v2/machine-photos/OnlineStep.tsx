/* eslint-disable i18next/no-literal-string -- icon names and link kinds only; every visible word goes through t() */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ModelLookupReply } from '@uptimo/shared/machine-plate';
import { specFieldOf, type MachineModelPage } from '@uptimo/shared/machine-specs';
import { Button } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Actions, FloorNote, Line } from '../../../ui/v2/floor-kit.js';
import { getLookup, lookupKey } from './api.js';
import { corrected, siteOf, tickedCount, webRows, type WebRow } from './model.js';
import { ValueRow } from './parts.js';

const POLL_MS = 3000;
/** A lookup that has not even started after this long was not queued: say so rather than wait for ever. */
const GIVE_UP_MS = 3 * 60_000;
const done = (reply: ModelLookupReply | undefined) =>
  reply?.status === 'ready' || reply?.status === 'failed';

/** Polls the lookup while it runs. Right after it is asked for it may not have started: that still reads as running. */
function useLookup(machineId: string): ModelLookupReply {
  const query = useQuery({
    queryKey: lookupKey(machineId),
    queryFn: () => getLookup(machineId),
    refetchInterval: (q) => (done(q.state.data) ? false : POLL_MS),
  });
  const [since] = useState(() => Date.now());
  const reply = query.data;
  if (reply && reply.status !== 'none') return reply;
  const late = query.dataUpdatedAt - since > GIVE_UP_MS;
  return { status: late ? 'failed' : 'reading', problem: null, searched: null, found: [] };
}

/** The link inside a value's row; a dealer listing says it is less sure than the maker's own page (note 4). */
function Source({ row }: { row: WebRow }) {
  const { t } = useTranslation();
  return (
    <span className="v2-mphoto-source" data-kind={row.kind}>
      <a href={row.url} target="_blank" rel="noreferrer noopener">
        {t(`machinePhotos.source.${row.kind}`, { site: siteOf(row.url) })}
      </a>
      {row.saved !== null ? <> · {t('machinePhotos.now', { value: row.saved })}</> : null}
    </span>
  );
}

function LookupNote({ reply }: { reply: ModelLookupReply }) {
  const { t } = useTranslation();
  if (reply.status === 'reading') return <Line quiet>{t('machinePhotos.searching')}</Line>;
  if (reply.status === 'failed')
    return (
      <FloorNote tone="loss" title={t('machinePhotos.lookupOff')}>
        {reply.problem}
      </FloorNote>
    );
  if (reply.found.length === 0)
    return <FloorNote tone="plan" title={t('machinePhotos.nothingFound')} />;
  return (
    <Notice tone="plan" icon="search" title={t('machinePhotos.online')}>
      {t('machinePhotos.onlineNote', { words: reply.searched ?? '' })}
    </Notice>
  );
}

const labelOf = (row: WebRow, t: ReturnType<typeof useTranslation>['t']) => {
  const unit = specFieldOf(row.key).unit;
  return unit ? `${t(`spec.${row.key}`)} (${unit})` : t(`spec.${row.key}`);
};

/**
 * Step 3 (S91): values found online for the model, apart from the plate's, each with its page inside its row. None
 * starts ticked: the person checks each against its page. Saved to the model's specs with the link (ADR 0380).
 */
export function OnlineStep(p: {
  machineId: string;
  page: MachineModelPage | null;
  busy: boolean;
  error: string | null;
  onSave: (rows: WebRow[]) => void;
  onSkip: () => void;
}) {
  const { t } = useTranslation();
  const reply = useLookup(p.machineId);
  const [rows, setRows] = useState<WebRow[]>([]);
  const found = reply.status === 'ready' ? reply.found : null;
  useEffect(() => {
    if (found) setRows(webRows(found, p.page));
  }, [found, p.page]);
  const set = (i: number, row: WebRow) => setRows((now) => now.map((r, j) => (j === i ? row : r)));
  const count = tickedCount(rows);
  return (
    <>
      <LookupNote reply={reply} />
      {rows.length > 0 ? (
        <ul className="v2-card v2-mphoto-values" aria-label={t('machinePhotos.online')}>
          {rows.map((row, i) => (
            <ValueRow
              key={row.key}
              id={`mphoto-web-${row.key}`}
              label={labelOf(row, t)}
              value={row.value}
              ticked={row.ticked}
              onTick={(on) => set(i, { ...row, ticked: on })}
              onValue={(value) => set(i, corrected(row, value))}
            >
              <Source row={row} />
            </ValueRow>
          ))}
        </ul>
      ) : null}
      {p.error ? <FloorNote tone="loss" title={p.error} /> : null}
      <Actions>
        <Button primary disabled={p.busy || count === 0} onClick={() => p.onSave(rows)}>
          {count > 0 ? t('machinePhotos.saveOnline', { count }) : t('machinePhotos.tickFirst')}
        </Button>
        <Button tier="ghost" disabled={p.busy} onClick={p.onSkip}>
          {t('machinePhotos.skip')}
        </Button>
      </Actions>
    </>
  );
}
