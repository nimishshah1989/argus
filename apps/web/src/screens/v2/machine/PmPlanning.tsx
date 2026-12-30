import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { pmPlanTitle, type PmOccurrenceListReply, type PmPlanReply } from '@uptimo/shared';
import { http } from '../../../data/index.js';
import { plantDay } from '../../../ui/v2/format.js';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { useDocHead } from '../doc-head/DocHead.js';
import './pm-planning.css';
import { PmScope, type Scope } from './PmScope.js';
import type { Spread } from './pm-scope.js';
import {
  FREQUENCIES,
  daysOf,
  frequencyOf,
  plansOf,
  suggestDates,
  type FrequencyKey,
} from './pm-frequency.js';

/**
 * PM planning on the machine page (Bhaven's review PM27, row 44): how often this machine has its PM, set here as on the
 * old machine card, and the next dates that follow from it, each added to the plan with one press. A planner (head,
 * admin) sees this; everyone else sees the dates alone. The plan is the machine's own `pm_plan` (one per machine);
 * a machine with none gets one, titled after the company's own PM form number when it has one (`pmPlanTitle`).
 */
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const message = (error: unknown) => (error instanceof Error ? error.message : '');

function saveFrequency(
  own: PmPlanReply | null,
  { machineId, title }: { machineId: string; title: string },
  intervalDays: number,
): Promise<PmPlanReply> {
  return own
    ? http(`/api/v1/settings/pm-plans/${own.id}`, json('PUT', { intervalDays }))
    : http('/api/v1/settings/pm-plans', json('POST', { title, machineId, intervalDays }));
}

type Plans = { own: PmPlanReply | null; fallback: PmPlanReply | null };

/**
 * S86 "all machines of this type": the type's plan takes the new interval (made if the type has none), then this
 * machine's own plan and the other machines' copies of the type's interval. Each is its own save, so a failure part-way
 * says so and pressing Save again finishes the rest.
 */
async function saveForType(
  plans: Plans,
  { category, title }: { category: string; title: string },
  intervalDays: number,
  spread: Spread,
): Promise<void> {
  await (plans.fallback
    ? http(`/api/v1/settings/pm-plans/${plans.fallback.id}`, json('PUT', { intervalDays }))
    : http('/api/v1/settings/pm-plans', json('POST', { title, category, intervalDays })));
  const ids = [...(plans.own ? [plans.own.id] : []), ...spread.copies];
  for (const id of ids)
    await http(`/api/v1/settings/pm-plans/${id}`, json('PUT', { intervalDays }));
}

type Asked = { days: number; scope: Scope; spread: Spread | null };

type Target = { machineId: string; category: string; title: string };

function scopedSave(plans: Plans, { machineId, category, title }: Target) {
  return async ({ days, scope, spread }: Asked): Promise<void> => {
    if (scope === 'all' && spread) await saveForType(plans, { category, title }, days, spread);
    else await saveFrequency(plans.own, { machineId, title }, days);
  };
}

/** Only this machine: no question to ask (a machine without a type, or back to its type's own interval). */
const ONLY: Scope = 'one';

function useRefresh() {
  const client = useQueryClient();
  return async () => {
    await client.invalidateQueries({ queryKey: ['pm-plans'] });
    await client.invalidateQueries({ queryKey: ['pm-dates'] });
  };
}

/** The old machine card's choices; "Default" only where the machine's category has a plan to fall back on. */
function optionsFor(
  t: ReturnType<typeof useTranslation>['t'],
  defaultDays: number | null,
): { key: FrequencyKey; label: string }[] {
  return [
    ...(defaultDays === null
      ? []
      : [
          {
            key: 'default' as const,
            label: t('review.upkeep.freq.default', { days: defaultDays }),
          },
        ]),
    ...FREQUENCIES.map((f) => ({ key: f.key, label: t(`review.upkeep.freq.${f.key}`) })),
    { key: 'custom', label: t('review.upkeep.freq.custom') },
  ];
}

function FrequencyPicker(p: {
  options: { key: FrequencyKey; label: string }[];
  value: FrequencyKey;
  onChange: (key: FrequencyKey) => void;
  custom: string;
  onCustom: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <label className="v2-select-field">
        {t('review.upkeep.freq.label')}
        <select value={p.value} onChange={(e) => p.onChange(e.target.value as FrequencyKey)}>
          {p.options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {p.value === 'custom' ? (
        <label className="v2-select-field">
          {t('review.upkeep.freq.everyDays')}
          <input
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={p.custom}
            onChange={(e) => p.onCustom(e.target.value)}
          />
        </label>
      ) : null}
    </>
  );
}

/** The picked frequency, starting from the machine's own interval or its type's. */
function useFrequency(plans: Plans) {
  const defaultDays = plans.fallback?.intervalDays ?? null;
  const now = plans.own?.intervalDays ?? null;
  const [key, setKey] = useState<FrequencyKey>(frequencyOf(now, defaultDays));
  const [custom, setCustom] = useState<string>(now === null ? '' : String(now));
  const days = daysOf(key, custom === '' ? null : Number(custom), defaultDays);
  return { defaultDays, now, key, setKey, custom, setCustom, days };
}

function FrequencyForm({
  machineId,
  code,
  category,
  plans,
}: {
  machineId: string;
  code: string;
  category: string;
  plans: Plans;
}) {
  const { t } = useTranslation();
  const refresh = useRefresh();
  const { defaultDays, now, key, setKey, custom, setCustom, days } = useFrequency(plans);
  const [asking, setAsking] = useState(false);
  const title = pmPlanTitle(useDocHead('pm', { formNo: '', title: '' }).formNo);
  const save = useMutation({
    mutationFn: scopedSave(plans, { machineId, category, title }),
    onSuccess: refresh,
  });
  if (asking && days !== null)
    return (
      <PmScope
        {...{ machineId, code, category, days }}
        before={now ?? defaultDays}
        pending={save.isPending}
        error={message(save.error)}
        onSave={(scope, spread) => save.mutate({ days, scope, spread })}
        onBack={() => setAsking(false)}
      />
    );
  const press = () => {
    if (days === null) return;
    // A machine with a type asks "all of this type, or only this one?" (S86); one without a type has only itself.
    if (category.trim() !== '' && key !== 'default') setAsking(true);
    else save.mutate({ days, scope: ONLY, spread: null });
  };
  return (
    <div className="v2-pm-freq">
      <FrequencyPicker
        options={optionsFor(t, defaultDays)}
        value={key}
        onChange={setKey}
        custom={custom}
        onCustom={setCustom}
      />
      <Button
        primary
        small
        disabled={days === null || days === now || save.isPending}
        onClick={press}
      >
        {t('review.upkeep.freq.save')}
      </Button>
      <p className="v2-sub">
        {now === null ? t('review.upkeep.freq.notSet') : t('review.upkeep.freq.now', { days: now })}
      </p>
      <ErrorNotice error={message(save.error)} />
    </div>
  );
}

function Suggestions({
  machineId,
  dates,
  plans,
}: {
  machineId: string;
  dates: PmOccurrenceListReply;
  plans: Plans;
}) {
  const { t, i18n } = useTranslation();
  const refresh = useRefresh();
  const dayText = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const intervalDays = plans.own?.intervalDays ?? null;
  const add = useMutation({
    mutationFn: (plannedOn: string) =>
      http('/api/v1/pm/occurrences', json('POST', { machineId, plannedOn })),
    onSuccess: refresh,
  });
  if (intervalDays === null) return null;
  const days = suggestDates({
    intervalDays,
    today: dates.today,
    lastDoneOn: plans.own?.lastDoneOn ?? null,
    // The full PM's own dates: another PM type's rounds never stand in for one (ADR 0278).
    dates: dates.items.filter((date) => !date.typeName),
  });
  return (
    <div className="v2-stack v2-gap-8">
      <h3 className="v2-h3">{t('review.upkeep.next.title')}</h3>
      <p className="v2-sub">{t('review.upkeep.next.sub', { days: intervalDays })}</p>
      {days.length === 0 ? (
        <p className="v2-sub">{t('review.upkeep.next.none')}</p>
      ) : (
        <ul className="v2-pm-next">
          {days.map((day) => (
            <li key={day}>
              <span className="v2-num">
                {i18n.language === 'en'
                  ? plantDay(day, true)
                  : dayText.format(new Date(`${day}T00:00:00Z`))}
              </span>
              <Button small disabled={add.isPending} onClick={() => add.mutate(day)}>
                {t('review.upkeep.next.add')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ErrorNotice error={message(add.error)} />
    </div>
  );
}

/** The planner's part of the PM block: frequency, then the next dates it gives. */
export function PmPlanning({
  machineId,
  code,
  category,
  dates,
  plans,
}: {
  machineId: string;
  code: string;
  category: string;
  dates: PmOccurrenceListReply;
  plans: readonly PmPlanReply[];
}) {
  const mine = plansOf(plans, machineId, category);
  return (
    <div className="v2-stack v2-gap-12">
      <FrequencyForm
        key={`${mine.own?.id ?? 'none'}-${mine.own?.intervalDays ?? ''}-${mine.fallback?.intervalDays ?? ''}`}
        machineId={machineId}
        code={code}
        category={category}
        plans={mine}
      />
      <Suggestions machineId={machineId} dates={dates} plans={mine} />
    </div>
  );
}
