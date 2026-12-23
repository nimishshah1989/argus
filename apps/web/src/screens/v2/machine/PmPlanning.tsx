import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { PmOccurrenceListReply, PmPlanReply } from '@uptimo/shared';
import { http } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import './pm-planning.css';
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
 * a machine with none gets one, titled after the plant's form.
 */
const PLAN_TITLE = 'Preventive maintenance (CE-MTN-F-02)';
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const message = (error: unknown) => (error instanceof Error ? error.message : '');

function saveFrequency(
  own: PmPlanReply | null,
  machineId: string,
  intervalDays: number,
): Promise<PmPlanReply> {
  return own
    ? http(`/api/v1/settings/pm-plans/${own.id}`, json('PUT', { intervalDays }))
    : http(
        '/api/v1/settings/pm-plans',
        json('POST', { title: PLAN_TITLE, machineId, intervalDays }),
      );
}

type Plans = { own: PmPlanReply | null; fallback: PmPlanReply | null };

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

function FrequencyForm({ machineId, plans }: { machineId: string; plans: Plans }) {
  const { t } = useTranslation();
  const refresh = useRefresh();
  const defaultDays = plans.fallback?.intervalDays ?? null;
  const now = plans.own?.intervalDays ?? null;
  const [key, setKey] = useState<FrequencyKey>(frequencyOf(now, defaultDays));
  const [custom, setCustom] = useState<string>(now === null ? '' : String(now));
  const days = daysOf(key, custom === '' ? null : Number(custom), defaultDays);
  const save = useMutation({
    mutationFn: (d: number) => saveFrequency(plans.own, machineId, d),
    onSuccess: refresh,
  });
  const options = optionsFor(t, defaultDays);
  return (
    <div className="v2-pm-freq">
      <label className="v2-select-field">
        {t('review.upkeep.freq.label')}
        <select value={key} onChange={(e) => setKey(e.target.value as FrequencyKey)}>
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {key === 'custom' ? (
        <label className="v2-select-field">
          {t('review.upkeep.freq.everyDays')}
          <input
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
        </label>
      ) : null}
      <Button
        primary
        small
        disabled={days === null || days === now || save.isPending}
        onClick={() => days !== null && save.mutate(days)}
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
  const dayText = new Intl.DateTimeFormat(i18n.language, {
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
              <span className="v2-num">{dayText.format(new Date(`${day}T00:00:00Z`))}</span>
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
  category,
  dates,
  plans,
}: {
  machineId: string;
  category: string;
  dates: PmOccurrenceListReply;
  plans: readonly PmPlanReply[];
}) {
  const mine = plansOf(plans, machineId, category);
  return (
    <div className="v2-stack v2-gap-12">
      <FrequencyForm
        key={`${mine.own?.id ?? 'none'}-${mine.own?.intervalDays ?? ''}`}
        machineId={machineId}
        plans={mine}
      />
      <Suggestions machineId={machineId} dates={dates} plans={mine} />
    </div>
  );
}
