/* eslint-disable i18next/no-literal-string -- keys and class names only; every visible word goes through t() */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui/v2/button.js';
import { DateField } from '../../../ui/v2/date-field.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { everyText, minutesText } from './model.js';
import { dayText, fillDates, fullDays, type MachineDraft } from './setup-model.js';

/** One PM of the kind, as its "Machines and dates" list needs it. */
export interface SetupPm {
  typeId: string | null;
  name: string;
  intervalDays: number | null;
  standardMinutes: number | null;
  /** Ticked at the machine: it has no dates to set. */
  check: boolean;
}

/** The first dates of all the machines at once: one day for all, or spread over the round. */
export function FillDates(p: {
  pm: SetupPm;
  drafts: MachineDraft[];
  today: string;
  onFill: (drafts: MachineDraft[]) => void;
}) {
  const { t } = useTranslation();
  const [from, setFrom] = useState('');
  const [how, setHow] = useState<'spread' | 'same'>('spread');
  const round = p.pm.intervalDays;
  const spread = how === 'spread' && round !== null;
  return (
    <div className="v2-ptype-fill">
      <DateField label={t('pmsetup.fill.from')} value={from} onChange={setFrom} />
      {round === null ? null : (
        <Segmented
          label={t('pmsetup.fill.how')}
          options={[
            { key: 'spread', label: t('pmsetup.fill.spread', { every: everyText(round, t) }) },
            { key: 'same', label: t('pmsetup.fill.same') },
          ]}
          value={how}
          onChange={setHow}
        />
      )}
      <Button
        small
        disabled={from < p.today}
        onClick={() => p.onFill(fillDates(p.drafts, from, spread ? round : null))}
      >
        {t('pmsetup.fill.go')}
      </Button>
    </div>
  );
}

const SHOWN = 3;

/** The days that would be too full, before anything is saved. */
export function FullDays({
  pm,
  drafts,
  today,
}: {
  pm: SetupPm;
  drafts: MachineDraft[];
  today: string;
}) {
  const { t } = useTranslation();
  const days = fullDays(drafts, { full: pm.typeId === null, minutes: pm.standardMinutes });
  if (days.length === 0) return null;
  const words = days.slice(0, SHOWN).map(({ day, machines, minutes, off }) => {
    const on = dayText(day, today, true);
    if (off) return t('pmsetup.full.off', { day: on });
    const count = t('pmsetup.full.machines', { count: machines });
    return minutes === null
      ? t('pmsetup.full.day', { day: on, count })
      : t('pmsetup.full.dayTime', { day: on, count, time: minutesText(minutes, t) });
  });
  const more = days.length - SHOWN;
  return (
    <p className="v2-ptype-warn" role="status">
      <strong>{t('pmsetup.full.title')}</strong> {words.join(' ')}
      {more > 0 ? ` ${t('pmsetup.full.more', { count: more })}` : ''}
    </p>
  );
}
