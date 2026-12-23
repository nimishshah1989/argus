/* eslint-disable i18next/no-literal-string -- field kinds, ids and class names only; every visible word goes through t() */
import { useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { isPmCheck, type PmDoneBy } from '@uptimo/shared/pm-types';
import { getConfig } from '../../../api.js';
import { useOnline } from '../../../data/index.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import {
  bodyOf,
  categoriesOf,
  daysIn,
  fullBodyOf,
  draftOf,
  isStep,
  missingIn,
  stepOptions,
  type TypeDraft,
  type TypeFacts,
} from './model.js';
import { PointsField } from './Points.js';
import './pm-types.css';

type Change = (patch: Partial<TypeDraft>) => void;
type FieldProps = { draft: TypeDraft; change: Change };

/** The step from a list; "Other" lets the days be typed. */
export function EveryField({
  value,
  onChange,
}: {
  value: string;
  onChange: (days: string) => void;
}) {
  const { t } = useTranslation();
  const [other, setOther] = useState(!isStep(value));
  return (
    <div className="v2-ptype-pair">
      <label className="v2-select-field">
        {t('pmtypes.field.every')}
        <select
          value={other ? 'other' : value}
          onChange={(e) => {
            setOther(e.target.value === 'other');
            if (e.target.value !== 'other') onChange(e.target.value);
          }}
        >
          {stepOptions(t).map((step) => (
            <option key={step.value} value={step.value}>
              {step.label}
            </option>
          ))}
          <option value="other">{t('pmtypes.every.other')}</option>
        </select>
      </label>
      {other ? (
        <NumberField label={t('pmtypes.field.days')} value={value} onChange={onChange} />
      ) : null}
    </div>
  );
}

export function NumberField(p: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="v2-crud-field">
      {p.label}
      <input
        type="number"
        min={1}
        step={1}
        inputMode="numeric"
        value={p.value}
        placeholder={p.placeholder}
        onChange={(e) => p.onChange(e.target.value)}
      />
    </label>
  );
}

/** The machine categories, each with how many machines it has. */
function CategoryField({ draft, change }: FieldProps) {
  const { t } = useTranslation();
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const all = categoriesOf(config.data?.machines ?? [], draft.categories);
  const toggle = (name: string) =>
    change({
      categories: draft.categories.includes(name)
        ? draft.categories.filter((one) => one !== name)
        : [...draft.categories, name],
    });
  return (
    <fieldset className="v2-ptype-set">
      <legend>{t('pmtypes.field.categories')}</legend>
      <div className="v2-ptype-ticks">
        {all.map((one) => (
          <label key={one.name} className="v2-target">
            <input
              type="checkbox"
              checked={draft.categories.includes(one.name)}
              onChange={() => toggle(one.name)}
            />
            {t('pmtypes.category', { name: one.name, count: one.machines })}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Tick(p: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="v2-target">
      <input type="checkbox" checked={p.on} onChange={(e) => p.onChange(e.target.checked)} />
      {p.label}
    </label>
  );
}

function WhoField({ draft, change }: FieldProps) {
  const { t } = useTranslation();
  const check = isPmCheck({ doneBy: draft.doneBy, intervalDays: daysIn(draft.days) });
  return (
    <>
      <div className="v2-crud-field">
        <span aria-hidden="true">{t('pmtypes.field.doneBy')}</span>
        <Segmented
          label={t('pmtypes.field.doneBy')}
          options={[
            { key: 'maintenance', label: t('pmtypes.doneBy.maintenance') },
            { key: 'operator', label: t('pmtypes.doneBy.operator') },
          ]}
          value={draft.doneBy}
          onChange={(doneBy) => change({ doneBy: doneBy as PmDoneBy })}
        />
      </div>
      {check ? null : (
        <>
          <Tick
            label={t('pmtypes.field.askProduction')}
            on={draft.askProduction}
            onChange={(askProduction) => change({ askProduction })}
          />
          <Tick
            label={t('pmtypes.field.covered')}
            on={draft.coveredByBigger}
            onChange={(coveredByBigger) => change({ coveredByBigger })}
          />
        </>
      )}
      <p className="v2-crud-hint" role="status">
        {t(check ? 'pmtypes.hint.check' : 'pmtypes.hint.job')}
      </p>
    </>
  );
}

function NameField({ draft, change }: FieldProps) {
  const { t } = useTranslation();
  return (
    <label className="v2-crud-field">
      {t('pmtypes.field.name')}
      <input value={draft.name} maxLength={80} onChange={(e) => change({ name: e.target.value })} />
    </label>
  );
}

interface FormProps {
  /** The type being changed; null adds one. */
  type: TypeFacts | null;
  title: string;
  /** What a new type starts with: the machine kind whose setup it is added from. */
  start?: Partial<TypeDraft>;
  /** Settings picks the machine categories; a machine's own type is for that machine. */
  forCategories: boolean;
  /** The full PM of a kind: its name and who does it are fixed, production is always asked. */
  fullPm?: boolean;
  save: (body: Record<string, unknown>) => Promise<unknown>;
  onClose: () => void;
}

/** Saves once at a time and keeps the server's own words when it refuses. */
function useSaving(save: FormProps['save'], onClose: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(body: Record<string, unknown>): Promise<void> {
    setBusy(true);
    setError('');
    try {
      await save(body);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '');
      setBusy(false);
    }
  }
  return { busy, error, send };
}

export function PmTypeForm(p: FormProps): ReactNode {
  const { t } = useTranslation();
  const online = useOnline();
  const [draft, setDraft] = useState(() => ({ ...draftOf(p.type), ...p.start }));
  const { busy, error, send } = useSaving(p.save, p.onClose);
  const change: Change = (patch) => setDraft((now) => ({ ...now, ...patch }));
  const missing = missingIn(draft, p.forCategories);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!missing && !busy && online)
      void send(p.fullPm ? fullBodyOf(draft) : bodyOf(draft, p.forCategories));
  };
  return (
    <form className="v2-card v2-crud-form v2-ptype-form" aria-label={p.title} onSubmit={submit}>
      <h3 className="v2-h3">{p.title}</h3>
      {p.fullPm ? null : <NameField draft={draft} change={change} />}
      {p.forCategories ? <CategoryField draft={draft} change={change} /> : null}
      <EveryField value={draft.days} onChange={(days) => change({ days })} />
      <NumberField
        label={t('pmtypes.field.minutes')}
        value={draft.minutes}
        onChange={(minutes) => change({ minutes })}
      />
      {p.fullPm ? (
        <p className="v2-crud-hint">{t('pmsetup.fullHint')}</p>
      ) : (
        <WhoField draft={draft} change={change} />
      )}
      <PointsField
        points={draft.points}
        onChange={(points) => change({ points })}
        check={isPmCheck({ doneBy: draft.doneBy, intervalDays: daysIn(draft.days) })}
      />
      <ErrorNotice error={error} />
      <p className="v2-crud-hint">
        {missing ? t(missing) : online ? '' : t('kit.form.needsConnection')}
      </p>
      <div className="v2-crud-actions">
        <button type="button" className="v2-btn v2-btn-ghost" onClick={p.onClose}>
          {t('action.cancel')}
        </button>
        <button
          type="submit"
          className="v2-btn v2-btn-primary"
          disabled={missing !== null || busy || !online}
        >
          {t(busy ? 'common.sending' : 'kit.crud.save')}
        </button>
      </div>
    </form>
  );
}
