import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getRecentCodes, type Config } from '../../../api.js';
import { categoryOptions, codeOptions, shiftOptions } from '../../../components/reportFields.js';
import { ChoiceField, Field } from '../../../ui/v2/close-kit.js';
import { Coded, WhoDidIt } from '../ticket/close/ReportSections.js';
import type { AddValues } from './model.js';

type Update = (patch: Partial<AddValues>) => void;
interface Props {
  values: AddValues;
  update: Update;
  config: Config;
  /**
   * Editing a breakdown's report (row 56, ADR 0214): the machine is shown, not picked, and the time it stopped is
   * left to Admin > Correct with the ticket's other times.
   */
  editing?: boolean;
}

/** Who saw it, as the old form's list; the stored word is the old one, so old and new entries count together. */
export const OBSERVERS = ['Operator', 'Setter', 'Supervisor', 'Engineer'] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="v2-card v2-pad v2-stack v2-ticket-gap">
      <h2 className="v2-h2">{title}</h2>
      {children}
    </section>
  );
}

function Typed(p: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'number' | 'date' | 'time';
  max?: number;
}) {
  return (
    <Field id={p.id} label={p.label}>
      <input
        id={p.id}
        type={p.type ?? 'text'}
        min={p.type === 'number' ? 0 : undefined}
        inputMode={p.type === 'number' ? 'numeric' : undefined}
        maxLength={p.max}
        value={p.value}
        onChange={(event) => p.onChange(event.target.value)}
      />
    </Field>
  );
}

function Long(p: {
  id: string;
  label: string;
  value: string;
  max: number;
  onChange: (v: string) => void;
}) {
  return (
    <Field id={p.id} label={p.label}>
      <textarea
        id={p.id}
        maxLength={p.max}
        value={p.value}
        onChange={(e) => p.onChange(e.target.value)}
      />
    </Field>
  );
}

/** Machine (its category beside it), date, the time it stopped and the shift. */
function MachineAndTiming({ values, update, config, editing }: Props) {
  const { t } = useTranslation();
  const machines = [...config.machines].sort((a, b) => a.code.localeCompare(b.code));
  const picked = machines.find((m) => m.id === values.machineId);
  const date = (
    <Typed
      id="add-date"
      type="date"
      label={t('bdReview.form.date')}
      value={values.date}
      onChange={(day) => update({ date: day })}
    />
  );
  return (
    <Section title={t('bdReview.form.machineTiming')}>
      {editing ? (
        <Field id="add-machine" label={t('bdReview.form.machine')}>
          <input id="add-machine" readOnly value={picked?.code ?? ''} />
        </Field>
      ) : (
        <ChoiceField
          id="add-machine"
          label={t('bdReview.form.machine')}
          value={values.machineId}
          options={machines.map((m) => ({ value: m.id, label: m.code }))}
          empty={t('closes.form.select')}
          onChange={(machineId) => update({ machineId })}
        />
      )}
      <Field id="add-category" label={t('bdReview.form.machineCategory')}>
        <input id="add-category" readOnly value={picked?.category ?? ''} />
      </Field>
      {editing ? (
        date
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {date}
          <Typed
            id="add-time"
            type="time"
            label={t('bdReview.form.stoppedAt')}
            value={values.stoppedAt}
            onChange={(stoppedAt) => update({ stoppedAt })}
          />
        </div>
      )}
      <ChoiceField
        id="add-shift"
        label={t('closes.form.shift')}
        value={values.shiftCode}
        options={shiftOptions(config.shifts)}
        empty={t('bdReview.form.shiftAuto')}
        onChange={(shift) => update({ shiftCode: shift })}
      />
    </Section>
  );
}

/** The problem, who saw it and what was done. */
function ProblemAndResolution({ values, update }: Omit<Props, 'config'>) {
  const { t } = useTranslation();
  return (
    <Section title={t('bdReview.form.problemResolution')}>
      <Long
        id="add-problem"
        label={t('bdReview.form.problem')}
        max={2000}
        value={values.problem}
        onChange={(problem) => update({ problem })}
      />
      <ChoiceField
        id="add-observed"
        label={t('closes.form.observedBy')}
        value={values.observedBy}
        options={OBSERVERS.map((o) => ({ value: o, label: t(`bdReview.observer.${o}`) }))}
        empty={t('closes.form.none')}
        onChange={(observedBy) => update({ observedBy })}
      />
      <Long
        id="add-action"
        label={t('closes.form.correctiveAction')}
        max={4000}
        value={values.correctiveAction}
        onChange={(correctiveAction) => update({ correctiveAction })}
      />
    </Section>
  );
}

/** Downtime (required), response and repair, then the category and the code. */
function DowntimeAndClass({ values, update, config }: Props) {
  const { t } = useTranslation();
  const recent = useQuery({ queryKey: ['recent-codes'], queryFn: getRecentCodes, retry: false });
  return (
    <Section title={t('bdReview.form.downtimeClass')}>
      <Typed
        id="add-downtime"
        type="number"
        label={t('bdReview.form.downtime')}
        value={values.downtimeMin}
        onChange={(downtimeMin) => update({ downtimeMin })}
      />
      <div className="grid grid-cols-2 gap-3">
        <Typed
          id="add-response"
          type="number"
          label={t('bdReview.form.response')}
          value={values.responseMin}
          onChange={(responseMin) => update({ responseMin })}
        />
        <Typed
          id="add-repair"
          type="number"
          label={t('bdReview.form.repair')}
          value={values.repairMin}
          onChange={(repairMin) => update({ repairMin })}
        />
      </div>
      <Coded
        id="add-maint"
        label={t('closes.form.maintCode')}
        value={values.failureComponent}
        options={codeOptions(config)}
        recent={recent.data?.failureComponent}
        onChange={(failureComponent) => update({ failureComponent })}
      />
      <Coded
        id="add-bd-category"
        label={t('closes.form.category')}
        value={values.breakdownCategory}
        options={categoryOptions(config)}
        recent={recent.data?.breakdownCategory}
        onChange={(breakdownCategory) => update({ breakdownCategory })}
      />
    </Section>
  );
}

/**
 * The old platform's breakdown form (Bhaven's review rows 58 and 56): Machine and timing, Problem and resolution,
 * Done by and supported by, Downtime and classification, Spares. Fields marked required in the old form are the ones
 * `addReady` asks for.
 */
export function BreakdownForm({ values, update, config, editing = false }: Props) {
  const { t } = useTranslation();
  return (
    <div className="v2-stack v2-ticket-gap">
      <MachineAndTiming values={values} update={update} config={config} editing={editing} />
      <ProblemAndResolution values={values} update={update} />
      <Section title={t('bdReview.form.who')}>
        <WhoDidIt values={values} update={update} config={config} />
      </Section>
      <DowntimeAndClass values={values} update={update} config={config} />
      <Section title={t('bdReview.form.spares')}>
        <Typed
          id="add-spare"
          label={t('closes.form.spare')}
          max={200}
          value={values.spareUsed}
          onChange={(spareUsed) => update({ spareUsed })}
        />
      </Section>
    </div>
  );
}
