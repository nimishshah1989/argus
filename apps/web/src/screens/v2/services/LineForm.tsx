import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  SERVICE_GROUPS,
  kindsOfGroup,
  type AssetRegisterReply,
  type ServiceGroup,
  type ServiceLineScope,
  type ServiceTypeReply,
} from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { ChoiceControl } from '../../../ui/v2/choice-control.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { addServiceLine, changeServiceLine, errorText, useRefreshServices } from './api.js';
import {
  MONTH_CHOICES,
  contractOf,
  draftEnd,
  draftFields,
  draftReady,
  typesOfGroup,
  type LineDraft,
} from './model.js';
import './services.css';

/**
 * "Add a line" and "Change line" on the machine page card (S82, ADR 0343): kind, type, start, months, vendor,
 * reference, not renewing, and the machines the line is for. A line shared by several machines asks before saving
 * whether the change is for all of them or only this machine, and lists the machines it would change.
 */

type Machine = { id: string; code: string };
const ALL: ServiceLineScope = 'all';
const ONE: ServiceLineScope = 'one';

export interface LineFormProps {
  machineId: string;
  code: string;
  draft: LineDraft;
  /** The line being changed; none when a new line is added. */
  line: AssetRegisterReply | null;
  lines: readonly AssetRegisterReply[];
  types: readonly ServiceTypeReply[];
  machines: readonly Machine[];
  onDone: () => void;
}

function MonthsField({ draft, set }: { draft: LineDraft; set: (d: Partial<LineDraft>) => void }) {
  const { t } = useTranslation();
  const other = !(MONTH_CHOICES as readonly string[]).includes(draft.months);
  const [typing, setTyping] = useState(other);
  return (
    <div className="v2-svc-field" role="group" aria-label={t('services.card.months')}>
      <span>{t('services.card.months')}</span>
      <div className="v2-chips">
        {MONTH_CHOICES.map((m) => (
          <button
            key={m}
            type="button"
            className="v2-chip"
            aria-pressed={!typing && draft.months === m}
            onClick={() => {
              setTyping(false);
              set({ months: m });
            }}
          >
            {m}
          </button>
        ))}
        <button
          type="button"
          className="v2-chip"
          aria-pressed={typing}
          onClick={() => setTyping(true)}
        >
          {t('services.card.other')}
        </button>
      </div>
      {typing ? (
        <input
          type="number"
          min={1}
          max={240}
          inputMode="numeric"
          aria-label={t('services.card.months')}
          value={draft.months}
          onChange={(e) => set({ months: e.target.value })}
        />
      ) : null}
    </div>
  );
}

function MachinesField(p: {
  draft: LineDraft;
  machines: readonly Machine[];
  set: (d: Partial<LineDraft>) => void;
  locked: boolean;
}) {
  const { t } = useTranslation();
  const codeOf = (id: string) => p.machines.find((m) => m.id === id)?.code ?? id;
  const rest = p.machines
    .filter((m) => !p.draft.machineIds.includes(m.id))
    .map((m) => ({ value: m.id, label: m.code }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <div className="v2-svc-field" role="group" aria-label={t('services.card.machines')}>
      <span>{t('services.card.machines')}</span>
      <div className="v2-chips">
        {p.draft.machineIds.map((id, i) => (
          <button
            key={id}
            type="button"
            className="v2-chip"
            aria-pressed
            disabled={p.locked || i === 0}
            onClick={() => p.set({ machineIds: p.draft.machineIds.filter((m) => m !== id) })}
          >
            {codeOf(id)}
          </button>
        ))}
      </div>
      {p.locked ? null : (
        <ChoiceControl
          id="v2-svc-add-machine"
          ariaLabel={t('services.card.addMachines')}
          value=""
          options={rest}
          empty={t('services.card.addMachines')}
          onChange={(id) => id && p.set({ machineIds: [...p.draft.machineIds, id] })}
        />
      )}
      {p.locked ? null : <p className="v2-sub">{t('services.card.machinesHint')}</p>}
    </div>
  );
}

function TypeField(p: {
  draft: LineDraft;
  types: readonly ServiceTypeReply[];
  set: (d: Partial<LineDraft>) => void;
}) {
  const { t } = useTranslation();
  const options = typesOfGroup(p.types, p.draft.group)
    .filter((type) => type.active || type.id === p.draft.serviceTypeId)
    .map((type) => ({
      value: type.id,
      label: type.form ? `${type.name} (${type.form})` : type.name,
    }));
  if (options.length === 0) return <p className="v2-sub">{t('services.card.noTypes')}</p>;
  return (
    <label className="v2-select-field">
      {t('services.card.type')}
      <ChoiceControl
        id="v2-svc-type"
        ariaLabel={t('services.card.type')}
        value={p.draft.serviceTypeId}
        options={options}
        empty={t('services.card.pickType')}
        onChange={(id) => {
          const type = p.types.find((x) => x.id === id);
          p.set({ serviceTypeId: id, ...(type?.months ? { months: String(type.months) } : {}) });
        }}
      />
    </label>
  );
}

/** The shared-line question: all machines on the contract, or this one alone. */
function ScopeAsk(p: {
  shared: AssetRegisterReply[];
  code: string;
  codeOf: (id: string | null) => string;
  busy: boolean;
  onPick: (scope: ServiceLineScope) => void;
}) {
  const { t } = useTranslation();
  const reference = p.shared[0]?.reference ?? t('services.card.contract');
  return (
    <div
      className="v2-svc-ask"
      role="group"
      aria-label={t('services.card.sharedAsk', { count: p.shared.length, reference })}
    >
      <p>{t('services.card.sharedAsk', { count: p.shared.length, reference })}</p>
      <div className="v2-row v2-gap-8">
        <Button primary disabled={p.busy} onClick={() => p.onPick(ALL)}>
          {t('services.card.sharedAll', { count: p.shared.length })}
        </Button>
        <Button disabled={p.busy} onClick={() => p.onPick(ONE)}>
          {t('services.card.sharedOne', { code: p.code })}
        </Button>
      </div>
      <p className="v2-sub">
        {t('services.card.sharedList', {
          codes: p.shared.map((l) => p.codeOf(l.machineId)).join(', '),
        })}
      </p>
    </div>
  );
}

/** Type, start, months and the day it ends; vendor, reference and not renewing. */
function LineFields(p: {
  draft: LineDraft;
  types: readonly ServiceTypeReply[];
  set: (d: Partial<LineDraft>) => void;
}) {
  const { t } = useTranslation();
  const { draft, set } = p;
  const type = p.types.find((x) => x.id === draft.serviceTypeId);
  const due = draft.group !== 'amc';
  const end = draftEnd(draft, type?.kind ?? kindsOfGroup(draft.group)[0] ?? null);
  return (
    <>
      <div className="v2-svc-row">
        <TypeField draft={draft} types={p.types} set={set} />
        <label className="v2-select-field">
          {due ? t('services.card.lastTest') : t('services.card.from')}
          <input
            type="date"
            value={draft.startsOn}
            onChange={(e) => set({ startsOn: e.target.value })}
          />
        </label>
        <MonthsField draft={draft} set={set} />
        {end ? (
          <span className="v2-sub">
            {due ? t('services.card.due', { date: end }) : t('services.card.ends', { date: end })}
          </span>
        ) : null}
      </div>
      <div className="v2-svc-row">
        <label className="v2-select-field">
          {t('services.card.vendor')}
          <input value={draft.vendor} onChange={(e) => set({ vendor: e.target.value })} />
        </label>
        <label className="v2-select-field">
          {t('services.card.reference')}
          <input value={draft.reference} onChange={(e) => set({ reference: e.target.value })} />
        </label>
        {due ? null : (
          <label className="v2-switch">
            <input
              type="checkbox"
              checked={draft.notRenewing}
              onChange={(e) => set({ notRenewing: e.target.checked })}
            />
            {t('services.card.notRenewing')}
          </label>
        )}
      </div>
    </>
  );
}

/** The save: a new line for every machine picked, or a change for the scope the person chose. */
function useLineSave(p: LineFormProps, draft: LineDraft) {
  const refresh = useRefreshServices();
  return useMutation({
    mutationFn: (scope: ServiceLineScope) =>
      p.line
        ? changeServiceLine(p.line.id, { ...draftFields(draft), scope })
        : addServiceLine({ ...draftFields(draft), machineIds: draft.machineIds }),
    onSuccess: async () => {
      await refresh();
      p.onDone();
    },
  });
}

export function LineForm(p: LineFormProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<LineDraft>(p.draft);
  const [asking, setAsking] = useState(false);
  const set = (d: Partial<LineDraft>) => setDraft((old) => ({ ...old, ...d }));
  const shared = p.line ? contractOf(p.line, p.lines) : [];
  const save = useLineSave(p, draft);
  const title = p.line ? t('services.card.change') : t('services.card.add');
  const codeOf = (id: string | null) => p.machines.find((m) => m.id === id)?.code ?? '';
  const ready = draftReady(draft);
  return (
    <section className="v2-svc-form" aria-label={title}>
      <h4 className="v2-h3">{title}</h4>
      {p.line ? null : (
        <Segmented<ServiceGroup>
          label={t('services.card.kind')}
          value={draft.group}
          options={SERVICE_GROUPS.map((g) => ({ key: g, label: t(`services.group.${g}`) }))}
          onChange={(group) => set({ group, serviceTypeId: '' })}
        />
      )}
      <LineFields draft={draft} types={p.types} set={set} />
      <MachinesField draft={draft} machines={p.machines} set={set} locked={p.line !== null} />
      {asking ? (
        <ScopeAsk
          shared={shared}
          code={p.code}
          codeOf={codeOf}
          busy={save.isPending}
          onPick={(scope) => save.mutate(scope)}
        />
      ) : (
        <div className="v2-row v2-gap-8">
          <Button
            primary
            disabled={!ready || save.isPending}
            onClick={() => (shared.length > 1 ? setAsking(true) : save.mutate(ONE))}
          >
            {t('services.card.save')}
          </Button>
          <Button onClick={p.onDone}>{t('services.card.back')}</Button>
        </div>
      )}
      {ready ? null : <p className="v2-sub">{t('services.card.needs')}</p>}
      <ErrorNotice
        error={save.error ? t('services.saveError', { message: errorText(save.error) }) : ''}
      />
    </section>
  );
}
