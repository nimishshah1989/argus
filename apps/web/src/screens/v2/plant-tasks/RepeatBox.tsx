/* eslint-disable i18next/no-literal-string -- ids, option values and unit keys only; every visible word goes through t() */
import { useTranslation } from 'react-i18next';
import type { MonthOn, Repeat, RepeatEnd } from '@uptimo/shared';
import { isoWeekday } from '@uptimo/domain/plant-tasks';
import { Field } from '../../../ui/v2/close-kit.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { formatShortDate } from './words.js';
import {
  nextDays,
  nthOf,
  quickLabel,
  quickOf,
  quickRepeat,
  sayRepeat,
  type QuickKey,
} from './model.js';

const QUICK: readonly QuickKey[] = [
  'none',
  'weekdays',
  'daily',
  'weekly',
  'monthlyDay',
  'monthlyNth',
  'custom',
];
const WEEK = [1, 2, 3, 4, 5, 6, 7] as const;
type Unit = 'day' | 'week' | 'month';
type Repeating = Exclude<Repeat, { every: 'none' }>;

/** A repeat with one part changed, keeping the rest as it was. */
function withUnit(r: Repeating, unit: Unit, startsOn: string): Repeating {
  const base = { interval: r.interval, ends: r.ends };
  if (unit === 'day') return { every: 'day', ...base };
  if (unit === 'week')
    return { every: 'week', ...base, days: r.every === 'week' ? r.days : [isoWeekday(startsOn)] };
  return {
    every: 'month',
    ...base,
    on: r.every === 'month' ? r.on : { day: Number(startsOn.slice(8, 10)) },
  };
}

function Every({
  value,
  startsOn,
  onChange,
}: {
  value: Repeating;
  startsOn: string;
  onChange: (r: Repeat) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field id="repeat-interval" label={t('repeat.every')}>
      <div className="v2-ptask-every">
        <input
          id="repeat-interval"
          type="number"
          inputMode="numeric"
          min={1}
          max={365}
          value={value.interval}
          onChange={(e) =>
            onChange({
              ...value,
              interval: Math.max(1, Math.min(365, Number(e.target.value) || 1)),
            })
          }
        />
        <select
          aria-label={t('repeat.every')}
          value={value.every}
          onChange={(e) => onChange(withUnit(value, e.target.value as Unit, startsOn))}
        >
          {(['day', 'week', 'month'] as const).map((u) => (
            <option key={u} value={u}>
              {t(`repeat.unit.${u}`)}
            </option>
          ))}
        </select>
      </div>
    </Field>
  );
}

/** The weekday buttons of a weekly repeat; at least one stays pressed. */
function Weekdays({
  value,
  onChange,
}: {
  value: Extract<Repeat, { every: 'week' }>;
  onChange: (r: Repeat) => void;
}) {
  const { t } = useTranslation();
  const toggle = (d: number) => {
    const has = value.days.includes(d);
    const days = has ? value.days.filter((x) => x !== d) : [...value.days, d].sort((a, b) => a - b);
    if (days.length > 0) onChange({ ...value, days });
  };
  return (
    <div role="group" aria-label={t('repeat.onDays')} className="v2-ptask-weekdays">
      {WEEK.map((d) => (
        <button
          key={d}
          type="button"
          aria-pressed={value.days.includes(d)}
          aria-label={t(`weekday.${d}`)}
          onClick={() => toggle(d)}
        >
          {t(`weekday.short.${d}`)}
        </button>
      ))}
    </div>
  );
}

/** A monthly repeat's day: the date, or "the 1st Monday" from the start day. */
function MonthOnPick({
  value,
  startsOn,
  onChange,
}: {
  value: Extract<Repeat, { every: 'month' }>;
  startsOn: string;
  onChange: (r: Repeat) => void;
}) {
  const { t } = useTranslation();
  const byDay: MonthOn = { day: Number(startsOn.slice(8, 10)) };
  const byNth: MonthOn = { nth: nthOf(startsOn), weekday: isoWeekday(startsOn) };
  return (
    <Segmented
      label={t('repeat.monthOn')}
      options={[
        { key: 'day', label: t('repeat.onDay', { n: byDay.day }) },
        {
          key: 'nth',
          label: t('repeat.onNth', {
            nth: t(`repeat.nth.${byNth.nth}`),
            day: t(`weekday.${byNth.weekday}`),
          }),
        },
      ]}
      value={'day' in value.on ? 'day' : 'nth'}
      onChange={(k) => onChange({ ...value, on: k === 'day' ? byDay : byNth })}
    />
  );
}

/** Ends: never, on a day, or after so many times (the calendar's three). */
function Ends({
  value,
  startsOn,
  onChange,
}: {
  value: Repeating;
  startsOn: string;
  onChange: (r: Repeat) => void;
}) {
  const { t } = useTranslation();
  const kind = 'until' in value.ends ? 'until' : 'count' in value.ends ? 'count' : 'never';
  const set = (ends: RepeatEnd) => onChange({ ...value, ends });
  return (
    <div className="v2-stack v2-ticket-gap-sm">
      <span className="v2-label">{t('repeat.ends')}</span>
      <Segmented
        label={t('repeat.ends')}
        options={[
          { key: 'never', label: t('repeat.ends.never') },
          { key: 'until', label: t('repeat.ends.until') },
          { key: 'count', label: t('repeat.ends.count') },
        ]}
        value={kind}
        onChange={(k) =>
          set(k === 'never' ? { never: true } : k === 'until' ? { until: startsOn } : { count: 10 })
        }
      />
      {'until' in value.ends ? (
        <Field id="repeat-until" label={t('repeat.ends.until')}>
          <input
            id="repeat-until"
            type="date"
            min={startsOn}
            value={value.ends.until}
            onChange={(e) => e.target.value && set({ until: e.target.value })}
          />
        </Field>
      ) : null}
      {'count' in value.ends ? (
        <Field id="repeat-count" label={t('repeat.ends.times')}>
          <input
            id="repeat-count"
            type="number"
            inputMode="numeric"
            min={1}
            max={1000}
            value={value.ends.count}
            onChange={(e) =>
              set({ count: Math.max(1, Math.min(1000, Number(e.target.value) || 1)) })
            }
          />
        </Field>
      ) : null}
    </div>
  );
}

/**
 * The task's Repeat box, as a calendar has it (Nimish, 1 Jan): a quick list worded from the start day ("Every week on
 * Friday"), and Custom for every N days / weeks on chosen days / months on a date or an "nth weekday", with Ends.
 * The rule is said back in one sentence with its next days, so the planner sees exactly what will be raised.
 */
export function RepeatBox({
  value,
  startsOn,
  custom,
  onChange,
  onCustom,
}: {
  value: Repeat;
  startsOn: string;
  /** Custom stays open once chosen, even when the rule happens to match a quick choice. */
  custom: boolean;
  onChange: (repeat: Repeat) => void;
  onCustom: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const chosen: QuickKey = custom ? 'custom' : quickOf(value, startsOn);
  const pick = (key: QuickKey) => {
    if (key === 'custom') {
      onCustom(true);
      if (value.every === 'none') onChange(quickRepeat('weekly', startsOn));
      return;
    }
    onCustom(false);
    onChange(quickRepeat(key, startsOn));
  };
  const show = (d: string) => formatShortDate(d, i18n.language);
  const days = nextDays(value, startsOn);
  return (
    <div className="v2-stack v2-ticket-gap">
      <Field id="repeat-quick" label={t('repeat.label')}>
        <select id="repeat-quick" value={chosen} onChange={(e) => pick(e.target.value as QuickKey)}>
          {QUICK.map((k) => (
            <option key={k} value={k}>
              {quickLabel(k, startsOn, t)}
            </option>
          ))}
        </select>
      </Field>
      {chosen === 'custom' && value.every !== 'none' ? (
        <div className="v2-ptask-custom v2-stack v2-ticket-gap">
          <Every value={value} startsOn={startsOn} onChange={onChange} />
          {value.every === 'week' ? <Weekdays value={value} onChange={onChange} /> : null}
          {value.every === 'month' ? (
            <MonthOnPick value={value} startsOn={startsOn} onChange={onChange} />
          ) : null}
          <Ends value={value} startsOn={startsOn} onChange={onChange} />
        </div>
      ) : null}
      {value.every !== 'none' ? (
        <div className="v2-ptask-say" role="status">
          <p className="v2-ptask-rule">{sayRepeat(value, startsOn, t, show)}</p>
          <p className="v2-sub">
            {days.length > 0
              ? `${t('repeat.next')}: ${days.map(show).join(' · ')}`
              : t('repeat.noneLeft')}
          </p>
        </div>
      ) : null}
    </div>
  );
}
