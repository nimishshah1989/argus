import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui/v2/button.js';
import { DateField } from '../../../ui/v2/date-field.js';
import { Panel } from '../../../ui/v2/panel.js';
import { getNextBest, nextBestKey } from './api.js';
import type { PmDate } from './model.js';
import { useDayWords } from './Table.js';

/**
 * Another day for a date: the server's next-best days first (ADR 0098: a free working day nearest the planned one, with
 * room in the plant's day, no other PM in the cell, the machine not down and someone free), then any day the reader
 * picks. Production's day is its agreement (ADR 0095 point 2);
 * maintenance's day goes back to production to be asked again (point 3).
 */
export function DayPicker({
  item,
  command,
  busy,
  onSubmit,
}: {
  item: PmDate;
  command: 'propose-date' | 'move';
  busy: boolean;
  onSubmit: (plannedOn: string, reason: string) => void;
}) {
  const { t } = useTranslation();
  const day = useDayWords();
  const next = useQuery({ queryKey: nextBestKey(item.id), queryFn: () => getNextBest(item.id) });
  const best = next.data?.suggestions ?? [];
  const [picked, setChosen] = useState<string | null>(null);
  const chosen = picked ?? best[0]?.day ?? '';
  const [reason, setReason] = useState('');
  return (
    <Panel title={t(`pmdates.${command}.title`)} sub={t(`pmdates.${command}.sub`)}>
      {best.length > 0 ? (
        <div className="v2-pmd-best" role="group" aria-label={t('pmdates.best')}>
          <span className="v2-sub">{t('pmdates.best')}</span>
          {best.map((s) => (
            <button
              key={s.day}
              type="button"
              className="v2-chip v2-pmd-chip"
              aria-pressed={chosen === s.day}
              onClick={() => setChosen(s.day)}
            >
              {day(s.day)}
              <span className="v2-sub">{t('pmdates.load', { n: s.plantPms })}</span>
            </button>
          ))}
        </div>
      ) : null}
      <DateField label={t('pmdates.otherDay')} value={chosen} onChange={setChosen} />
      <label className="v2-crud-field">
        {t('pmdates.reasonOptional')}
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      </label>
      <div className="v2-crud-actions">
        <Button
          primary
          disabled={busy || chosen === '' || chosen === item.plannedOn}
          onClick={() => onSubmit(chosen, reason)}
        >
          {t(`pmdates.${command}.send`, { day: chosen ? day(chosen) : '' })}
        </Button>
      </div>
    </Panel>
  );
}
