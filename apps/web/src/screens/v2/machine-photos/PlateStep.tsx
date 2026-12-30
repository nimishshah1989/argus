import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { PlateReadingReply } from '@uptimo/shared/machine-plate';
import { Button } from '../../../ui/v2/button.js';
import { Actions, FloorNote, Line } from '../../../ui/v2/floor-kit.js';
import { getPlate, plateKey } from './api.js';
import { corrected, plateRows, tickedCount, type PlateRow } from './model.js';
import { ValueRow, WidePhoto, usePreview } from './parts.js';

const POLL_MS = 2000;

/** Polls the reading while it runs; null when there is nothing to read (no plate photo, or reading is off). */
function usePlate(machineId: string, fileId: string | null): PlateReadingReply | null {
  const query = useQuery({
    queryKey: plateKey(machineId, fileId ?? ''),
    queryFn: () => getPlate(machineId, fileId!),
    enabled: fileId !== null,
    refetchInterval: (q) =>
      q.state.data?.status === 'ready' || q.state.data?.status === 'failed' ? false : POLL_MS,
  });
  return fileId === null ? null : (query.data ?? { status: 'reading', problem: null, values: [] });
}

function ReadingNote({ reading, off }: { reading: PlateReadingReply | null; off: string | null }) {
  const { t } = useTranslation();
  if (off)
    return (
      <FloorNote tone="risk" title={t('machinePhotos.readOff')}>
        {off}
      </FloorNote>
    );
  if (!reading) return null;
  if (reading.status === 'reading') return <Line quiet>{t('machinePhotos.reading')}</Line>;
  if (reading.status === 'failed')
    return (
      <FloorNote tone="loss" title={t('machinePhotos.readOff')}>
        {reading.problem}
      </FloorNote>
    );
  if (reading.values.length === 0)
    return <FloorNote tone="risk" title={t('machinePhotos.notPlate')} />;
  return <Line quiet>{t('machinePhotos.checkHint')}</Line>;
}

/**
 * Step 2 (S91): the plate photo stays in view while every field is checked in one card. A clear reading starts
 * ticked; a doubtful one starts unticked with its reason; a blank is typed in or left blank, never guessed.
 */
export function PlateStep(p: {
  machineId: string;
  plate: File | null;
  fileId: string | null;
  /** Why the plate is not read for this company, in plain words; null when it is. */
  off: string | null;
  busy: boolean;
  error: string | null;
  onSave: (rows: PlateRow[]) => void;
  onRetake: () => void;
}) {
  const { t } = useTranslation();
  const plateUrl = usePreview(p.plate);
  const reading = usePlate(p.machineId, p.off ? null : p.fileId);
  const [rows, setRows] = useState<PlateRow[]>(() => plateRows([]));
  const ready = reading?.status === 'ready' ? reading.values : null;
  useEffect(() => {
    if (ready) setRows(plateRows(ready));
  }, [ready]);
  const set = (i: number, row: PlateRow) =>
    setRows((now) => now.map((r, j) => (j === i ? row : r)));
  const count = tickedCount(rows);
  return (
    <>
      {plateUrl ? <WidePhoto src={plateUrl} name={t('machinePhotos.plate')} sticky /> : null}
      <ReadingNote reading={reading} off={p.off} />
      <ul className="v2-card v2-mphoto-values" aria-label={t('machinePhotos.fromPlate')}>
        {rows.map((row, i) => (
          <ValueRow
            key={row.key}
            id={`mphoto-${row.key}`}
            label={t(`machinePhotos.field.${row.key}`)}
            value={row.value}
            ticked={row.ticked}
            placeholder={t('machinePhotos.blank')}
            onTick={(on) => set(i, { ...row, ticked: on })}
            onValue={(value) => set(i, corrected(row, value))}
          >
            {row.doubt && !row.ticked ? <span className="v2-mphoto-doubt">{row.doubt}</span> : null}
          </ValueRow>
        ))}
      </ul>
      {p.error ? <FloorNote tone="loss" title={p.error} /> : null}
      <Actions>
        <Button
          primary
          disabled={p.busy || reading?.status === 'reading'}
          onClick={() => p.onSave(rows)}
        >
          {count > 0 ? t('machinePhotos.savePlate', { count }) : t('machinePhotos.saveNone')}
        </Button>
        <Button tier="ghost" disabled={p.busy} onClick={p.onRetake}>
          {t('machinePhotos.retakePlate')}
        </Button>
      </Actions>
    </>
  );
}
