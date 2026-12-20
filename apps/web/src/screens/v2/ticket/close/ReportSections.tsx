/* eslint-disable i18next/no-literal-string -- prop values only; every visible string goes through t() */
import { useCallback, useRef, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getRecentCodes, type Config } from '../../../../api.js';
import { useSpeechService } from '../../../../data/index.js';
import { ChoiceField, CodePicker, Field, type CodeOption } from '../../../../ui/v2/close-kit.js';
import { SpeakToFill } from '../../../../ui/v2/speak-field.js';
import type { SpeakService } from '../../../../ui/v2/voice-note.js';
import {
  DONE_SLOTS,
  activePeople,
  categoryOptions,
  codeOptions,
  shiftOptions,
  type ReportValues,
} from '../../../../components/reportFields.js';
import { afterSpeaking, afterTyping, type SpokenBoxText } from './spoken.js';
import { SparesPicker } from '../../spares/Picker.js';

export interface SectionProps {
  values: ReportValues;
  update: (patch: Partial<ReportValues>) => void;
  config: Config;
}

/** The server's caps on the report's one-line boxes. */
const TEXT_MAX = { spareUsed: 200, handoverName: 120 } as const;

/** A report list: "Select" first, or a dash for "nobody" on an optional box. */
function Choice(props: Omit<Parameters<typeof ChoiceField>[0], 'empty'> & { empty?: string }) {
  const { t } = useTranslation();
  return <ChoiceField {...props} empty={props.empty ?? t('closes.form.select')} />;
}

/** A calendar day such as 2026-11-14 as "14 Nov 2026". */
function formatDay(date: string): string {
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

/**
 * A long text box of the report with "Speak in Gujarati" under it, where Bhavin's maintenance form has it. What the
 * technician approves in the sheet is added to the box in English; the box is typed in as before.
 */
function SpokenBox(p: {
  id: string;
  label: string;
  max: number;
  value: string;
  /** The words as spoken so far for this box; empty when it was only typed. */
  lang: string;
  placeholder?: string;
  speech: SpeakService;
  /** The keyboard-microphone line is said once on the form, under the first box. */
  hint?: boolean;
  onChange: (value: string, lang: string) => void;
}) {
  const set = (next: SpokenBoxText) => p.onChange(next.value, next.lang);
  return (
    <Field id={p.id} label={p.label}>
      <textarea
        id={p.id}
        maxLength={p.max}
        placeholder={p.placeholder}
        value={p.value}
        onChange={(event) => set(afterTyping(p.lang, event.target.value))}
      />
      <SpeakToFill
        fieldName={p.label}
        service={p.speech}
        hint={p.hint}
        onUse={(spoken) => set(afterSpeaking(p, spoken, p.max))}
      />
    </Field>
  );
}

const nameOptions = (config: Config) =>
  activePeople(config.people).map((person) => ({ value: person.name, label: person.name }));

/** Machine, date, shift, the problem and what was done (the top of v3's form). */
export function WhatHappened({
  values,
  update,
  config,
  machineCode,
}: SectionProps & { machineCode: string }) {
  const { t } = useTranslation();
  const speech = { problem: useSpeechService('problem'), action: useSpeechService('action') };
  const names = nameOptions(config);
  return (
    <div className="flex flex-col gap-3">
      <Field id="report-machine" label={t('closes.form.machine')}>
        <input id="report-machine" readOnly value={machineCode} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="report-date" label={t('closes.form.date')}>
          <input id="report-date" readOnly value={formatDay(values.date)} />
        </Field>
        <Choice
          id="report-shift"
          label={t('closes.form.shift')}
          value={values.shiftCode}
          options={shiftOptions(config.shifts)}
          onChange={(shift) => update({ shiftCode: shift })}
        />
      </div>
      <SpokenBox
        id="report-problem"
        label={t('closes.form.problem')}
        max={2000}
        value={values.problem}
        lang={values.problemLang ?? ''}
        speech={speech.problem}
        onChange={(problem, problemLang) => update({ problem, problemLang })}
      />
      <Choice
        id="report-observed"
        label={t('closes.form.observedBy')}
        value={values.observedBy}
        options={names}
        onChange={(observedBy) => update({ observedBy })}
      />
      <SpokenBox
        id="report-corrective"
        label={t('closes.form.correctiveAction')}
        max={4000}
        placeholder={t('closes.form.correctivePlaceholder')}
        value={values.correctiveAction}
        lang={values.correctiveActionLang ?? ''}
        speech={speech.action}
        hint={false}
        onChange={(correctiveAction, correctiveActionLang) =>
          update({ correctiveAction, correctiveActionLang })
        }
      />
    </div>
  );
}

const DONE_LABELS = ['closes.form.doneBy', 'closes.form.doneBy2', 'closes.form.doneBy3'] as const;

/** Done By (three boxes, the first required) and Supported By (one). */
export function WhoDidIt({ values, update, config }: SectionProps) {
  const { t } = useTranslation();
  const people = activePeople(config.people).map((p) => ({ value: p.id, label: p.name }));
  const done = (slot: number) => (
    <Choice
      key={slot}
      id={`report-done-${slot}`}
      label={t(DONE_LABELS[slot]!)}
      value={values.doneBy[slot] ?? ''}
      options={people}
      empty={slot === 0 ? undefined : t('closes.form.none')}
      onChange={(id) => {
        const doneBy = Array.from({ length: DONE_SLOTS }, (_, i) => values.doneBy[i] ?? '');
        doneBy[slot] = id;
        update({ doneBy });
      }}
    />
  );
  return (
    <div className="flex flex-col gap-3">
      {done(0)}
      <div className="grid grid-cols-2 gap-3">
        {done(1)}
        {done(2)}
      </div>
      <Choice
        id="report-supported"
        label={t('closes.form.supportedBy')}
        value={values.supportedBy}
        options={people}
        empty={t('closes.form.none')}
        onChange={(supportedBy) => update({ supportedBy })}
      />
    </div>
  );
}

/** A coded list of the close as a searchable pick with this login's last codes on top. */
export function Coded(props: {
  id: string;
  label: string;
  value: string;
  options: CodeOption[];
  recent: readonly string[] | undefined;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <CodePicker
      {...props}
      recent={props.recent ?? []}
      empty={t('closes.form.select')}
      search={t('closes.form.searchCodes')}
      recentLabel={t('closes.form.usedLast')}
      allLabel={t('closes.form.allCodes')}
    />
  );
}

/** The spare: the spares picker when the job is known (its lines write the report's text), else the text box. */
function SpareField({
  ticketId,
  update,
  field,
}: {
  ticketId?: string;
  update: SectionProps['update'];
  field: ReactNode;
}) {
  const latest = useRef(update);
  latest.current = update;
  const setText = useCallback((spareUsed: string) => latest.current({ spareUsed }), []);
  return ticketId ? (
    <SparesPicker ticketId={ticketId} onText={setText} fallback={field} />
  ) : (
    <>{field}</>
  );
}

/**
 * The down time (read only), the classification, the spares and the handover. With the job's id the spares are picked
 * from the list (ADR 0090) and the report's spare text is written from the lines; without it, or without the spares
 * right, the spare stays a text box.
 */
export function Classification({
  values,
  update,
  config,
  ticketId,
}: SectionProps & { ticketId?: string }) {
  const { t } = useTranslation();
  // An extra: offline or refused, the lists still work, just without the recent codes on top.
  const recent = useQuery({ queryKey: ['recent-codes'], queryFn: getRecentCodes, retry: false });
  const field = (id: string, label: string, key: 'spareUsed' | 'handoverName', hint: string) => (
    <Field id={id} label={label}>
      <input
        id={id}
        placeholder={hint}
        maxLength={TEXT_MAX[key]}
        value={values[key]}
        onChange={(event) => update({ [key]: event.target.value })}
      />
    </Field>
  );
  return (
    <div className="flex flex-col gap-3">
      <Field id="report-downtime" label={t('closes.form.downtime')}>
        <input id="report-downtime" readOnly value={values.downtimeMin} />
      </Field>
      <Coded
        id="report-category"
        label={t('closes.form.category')}
        value={values.breakdownCategory}
        options={categoryOptions(config)}
        recent={recent.data?.breakdownCategory}
        onChange={(breakdownCategory) => update({ breakdownCategory })}
      />
      {/* R2: the floor keeps the plant's word; only where the options come from changed (ticket 47). */}
      <Coded
        id="report-maint"
        label={t('closes.form.maintCode')}
        value={values.failureComponent}
        options={codeOptions(config)}
        recent={recent.data?.failureComponent}
        onChange={(failureComponent) => update({ failureComponent })}
      />
      <SpareField
        ticketId={ticketId}
        update={update}
        field={field(
          'report-spare',
          t('closes.form.spare'),
          'spareUsed',
          t('closes.form.sparePlaceholder'),
        )}
      />
      {field(
        'report-handover',
        t('closes.form.handover'),
        'handoverName',
        t('closes.form.handoverPlaceholder'),
      )}
    </div>
  );
}
