import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { rosterReplySchema, type RosterReply } from '@uptimo/shared/escalation-settings';
import type { Person } from '@uptimo/shared/config';
import type { ShiftReply } from '@uptimo/shared/plant-settings';
import { ApiError, copyRoster, getConfig } from '../../../api.js';
import type { CrudChoice, CrudCtx, CrudSpec, LabelKey } from '../../../patterns/crud-spec.js';
import { CrudPage } from '../../../ui/v2/crud-page.js';
import { peopleLookup } from './people-lookup.js';
import { UploadPanel } from '../setup/Upload.js';

const ROSTER_STEP = 'duty-roster' as const;

/** The duty roster (ticket 31): one line per person, day, shift and rung of the ladder. */

const rowsOf = <T,>(c: CrudCtx, name: string) => c.lookups[name] as T[];
const LEVELS: readonly RosterReply['level'][] = ['L1', 'L2', 'L3', 'L4', 'vendor'];
const LEVEL_KEY: Record<RosterReply['level'], LabelKey> = {
  L1: 'plant.roster.level.L1',
  L2: 'plant.roster.level.L2',
  L3: 'plant.roster.level.L3',
  L4: 'plant.roster.level.L4',
  vendor: 'plant.roster.level.vendor',
};

const levelText = (level: RosterReply['level'], c: CrudCtx) => c.t(LEVEL_KEY[level]);
const shiftName = (c: CrudCtx, id: string) =>
  rowsOf<ShiftReply>(c, 'shifts').find((shift) => shift.id === id)?.name ?? '';
const personName = (c: CrudCtx, id: string) =>
  rowsOf<Person>(c, 'people').find((person) => person.id === id)?.name ?? '';
const shiftChoices = (c: CrudCtx): CrudChoice[] =>
  rowsOf<ShiftReply>(c, 'shifts')
    .filter((shift) => shift.active)
    .map((shift) => ({ value: shift.id, label: shift.name }));
const personChoices = (c: CrudCtx): CrudChoice[] =>
  rowsOf<Person>(c, 'people')
    .filter((person) => person.active)
    .map((person) => ({ value: person.id, label: person.name }));
const levelChoices = (c: CrudCtx): CrudChoice[] =>
  LEVELS.map((level) => ({ value: level, label: levelText(level, c) }));

export const rosterSpec: CrudSpec<RosterReply> = {
  key: 'roster',
  path: '/api/v1/roster',
  schema: rosterReplySchema,
  titleKey: 'plant.roster.title',
  emptyKey: 'plant.roster.empty',
  addKey: 'plant.roster.add',
  footnoteKey: 'plant.audit',
  lookups: {
    shifts: { key: 'shifts', path: '/api/v1/shifts' },
    people: peopleLookup,
  },
  fields: [
    { name: 'date', labelKey: 'plant.roster.date', required: true },
    {
      name: 'shiftId',
      labelKey: 'plant.roster.shift',
      kind: 'choice',
      required: true,
      choices: shiftChoices,
    },
    {
      name: 'personId',
      labelKey: 'plant.roster.person',
      kind: 'choice',
      required: true,
      choices: personChoices,
    },
    {
      name: 'level',
      labelKey: 'plant.roster.level',
      kind: 'choice',
      required: true,
      choices: levelChoices,
    },
  ],
  look: (row, c) => ({
    title: personName(c, row.personId),
    sub: [row.date, shiftName(c, row.shiftId), levelText(row.level, c)].filter(Boolean).join(' · '),
  }),
  columns: [
    { labelKey: 'plant.roster.date', cell: (row) => row.date, sortKey: (row) => row.date },
    {
      labelKey: 'plant.roster.shift',
      cell: (row, c) => shiftName(c, row.shiftId),
      sortKey: (row, c) => shiftName(c, row.shiftId),
    },
    {
      labelKey: 'plant.roster.person',
      cell: (row, c) => personName(c, row.personId),
      sortKey: (row, c) => personName(c, row.personId),
    },
    {
      labelKey: 'plant.roster.level',
      cell: (row, c) => levelText(row.level, c),
      sortKey: (row) => row.level,
    },
  ],
  search: {
    labelKey: 'plant.roster.search',
    text: (row, c) => `${personName(c, row.personId)} ${row.date}`,
  },
};

/** The plant's own day, the one the server's roster floor and window use. */
export const todayIn = (timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());

/** One action below the list: repeat a day's roster over the next seven days, once. */
function CopyRoster() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<{ created: number; skipped: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const date = picked ?? (config.data ? todayIn(config.data.timeZone) : '');

  async function copy(): Promise<void> {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await copyRoster(date));
      await client.invalidateQueries({ queryKey: [rosterSpec.key] });
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : t('kit.crud.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="v2-card v2-pad v2-stack v2-gap-6">
      <div className="v2-crud-actions v2-roster-copy">
        <label className="v2-crud-field" htmlFor="roster-copy-date">
          {t('plant.roster.copyDate')}
          <input
            id="roster-copy-date"
            type="date"
            value={date}
            onChange={(event) => setPicked(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="v2-btn v2-btn-primary"
          onClick={() => void copy()}
          disabled={busy || !date}
        >
          {busy ? t('common.sending') : t('plant.roster.copy')}
        </button>
      </div>
      {result ? (
        <p role="status" className="v2-seg v2-seg-gain">
          {t('plant.roster.copied', { created: result.created, skipped: result.skipped })}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="v2-seg v2-seg-loss">
          {error}
        </p>
      ) : null}
      <p className="v2-crud-hint">{t('plant.roster.copyHint')}</p>
    </div>
  );
}

/** The roster list, then the copy-week action under it (design lock, slice 8). */
export function RosterScreen() {
  return (
    <div className="v2-stack v2-gap-6">
      <CrudPage spec={rosterSpec} tools={(add) => <UploadPanel step={ROSTER_STEP} add={add} />} />
      <CopyRoster />
    </div>
  );
}
