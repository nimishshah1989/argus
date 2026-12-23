import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { MachinePmType } from '@uptimo/shared/pm-types';
import { useOnline } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { listMachineTypes, machineTypesKey, savePlan, saveMachineType } from './api.js';
import { EveryField, NumberField, PmTypeForm } from './Form.js';
import { daysIn, everyText, minutesIn, minutesText } from './model.js';
import { RowButtons, TypesTable } from './Rows.js';

/**
 * Every PM of one machine on its page (ADR 0278, Bhaven's PM30): the full PM first, then the types it takes from its
 * category. Whoever plans PMs sets what this machine does differently, switches a type off here or adds one for this
 * machine alone; everyone else reads the list.
 */
type T = ReturnType<typeof useTranslation>['t'];

/** What this machine does differently from its type, in words. */
export function differsText(type: MachinePmType, t: T): string {
  if (type.typeId === null) return t('pmtypes.machine.full');
  if (!type.active && type.offReason) return t('pmsetup.cell.offWhy', { why: type.offReason });
  if (type.onlyHere) return t('pmtypes.machine.onlyHere');
  const usual = type.standard;
  if (!usual) return '';
  const own = [
    usual.intervalDays === type.intervalDays ? null : everyText(usual.intervalDays, t),
    usual.standardMinutes === type.standardMinutes ? null : minutesText(usual.standardMinutes, t),
  ].filter((one) => one !== null);
  return own.length === 0
    ? t('pmtypes.machine.same')
    : t('pmtypes.machine.differs', { usual: own.join(', ') });
}

/** This machine's own frequency and time for a shared type; the full PM's frequency has its own form below. */
function OwnFigures(p: {
  type: MachinePmType;
  save: (body: Record<string, unknown>) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const online = useOnline();
  const { type } = p;
  const [days, setDays] = useState(String(type.intervalDays ?? ''));
  const [minutes, setMinutes] = useState(type.standardMinutes ? String(type.standardMinutes) : '');
  const isFull = type.typeId === null;
  const usual = type.standard;
  const save = useMutation({
    // A figure equal to the type's own is stored as "the type's", so the machine follows a later change to it.
    mutationFn: () => {
      const every = daysIn(days);
      const length = minutesIn(minutes);
      return p.save({
        ...(isFull ? {} : { intervalDays: every === usual?.intervalDays ? null : every }),
        standardMinutes: !isFull && length === usual?.standardMinutes ? null : length,
      });
    },
    onSuccess: p.onClose,
  });
  const bad =
    (!isFull && daysIn(days) === null) || (minutes.trim() !== '' && minutesIn(minutes) === null);
  return (
    <form
      className="v2-crud-form v2-ptype-form"
      aria-label={t('kit.crud.editTitle', { name: type.name })}
      onSubmit={(event) => {
        event.preventDefault();
        if (!bad && online) save.mutate();
      }}
    >
      <h3 className="v2-h3">{t('kit.crud.editTitle', { name: type.name })}</h3>
      {isFull ? null : <EveryField value={days} onChange={setDays} />}
      <NumberField label={t('pmtypes.field.minutes')} value={minutes} onChange={setMinutes} />
      <p className="v2-crud-hint">
        {t(isFull ? 'pmtypes.machine.fullHint' : 'pmtypes.machine.ownHint')}
      </p>
      <ErrorNotice error={save.error instanceof Error ? save.error.message : ''} />
      <div className="v2-crud-actions">
        <button type="button" className="v2-btn v2-btn-ghost" onClick={p.onClose}>
          {t('action.cancel')}
        </button>
        <button
          type="submit"
          className="v2-btn v2-btn-primary"
          disabled={bad || save.isPending || !online}
        >
          {t(save.isPending ? 'common.sending' : 'kit.crud.save')}
        </button>
      </div>
    </form>
  );
}

/** The type open for editing here, or a new one for this machine. */
function Editor(p: {
  machineId: string;
  code: string;
  open: MachinePmType | 'new';
  refresh: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { open } = p;
  const type = open === 'new' ? null : open;
  const save = async (body: Record<string, unknown>) => {
    if (type && type.typeId === null) await savePlan(type.planId, body);
    else await saveMachineType(p.machineId, type?.typeId ?? null, body);
    await p.refresh();
  };
  if (type && !type.onlyHere) return <OwnFigures type={type} save={save} onClose={p.onClose} />;
  return (
    <PmTypeForm
      type={type}
      title={
        type
          ? t('kit.crud.editTitle', { name: type.name })
          : t('pmtypes.machine.addTitle', { machine: p.code })
      }
      forCategories={false}
      save={save}
      onClose={p.onClose}
    />
  );
}

/** A change here moves the machine's dates and plans too. */
function useRefresh() {
  const client = useQueryClient();
  return async () => {
    await Promise.all(
      ['pm-types', 'pm-plans', 'pm-dates'].map((key) =>
        client.invalidateQueries({ queryKey: [key] }),
      ),
    );
  };
}

/** A PM is switched back on at once; switching it off asks why first. The full PM has no switch. */
const switchOf = (type: MachinePmType, off: () => void, on: () => void) =>
  type.typeId === null ? undefined : type.active ? off : on;

/** Why this machine does not have the PM: kept with it, so the next planner knows. */
function LeaveOut(p: {
  machineId: string;
  code: string;
  type: MachinePmType;
  refresh: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const online = useOnline();
  const [why, setWhy] = useState('');
  const names = { name: p.type.name, code: p.code };
  const save = useMutation({
    mutationFn: () =>
      saveMachineType(p.machineId, p.type.typeId, { active: false, offReason: why.trim() }),
    onSuccess: async () => {
      await p.refresh();
      p.onClose();
    },
  });
  const ready = why.trim() !== '' && online && !save.isPending;
  return (
    <form
      className="v2-crud-form v2-ptype-form"
      aria-label={t('pmsetup.leave.title', names)}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) save.mutate();
      }}
    >
      <h3 className="v2-h3">{t('pmsetup.leave.title', names)}</h3>
      <label className="v2-crud-field">
        {t('pmsetup.why')}
        <input value={why} maxLength={200} onChange={(e) => setWhy(e.target.value)} />
      </label>
      <ErrorNotice error={save.error instanceof Error ? save.error.message : ''} />
      <div className="v2-crud-actions">
        <button type="button" className="v2-btn v2-btn-ghost" onClick={p.onClose}>
          {t('action.cancel')}
        </button>
        <button type="submit" className="v2-btn v2-btn-primary" disabled={!ready}>
          {t('kit.crud.switchOff')}
        </button>
      </div>
    </form>
  );
}

/** The planner's buttons on one row; the full PM has no switch, and none at all while it is the category's own plan. */
function PlannerButtons(p: {
  machineId: string;
  type: MachinePmType;
  refresh: () => Promise<void>;
  onEdit: () => void;
  onLeaveOut: () => void;
  onError: (message: string) => void;
}) {
  const online = useOnline();
  const { type } = p;
  const flip = useMutation({
    mutationFn: () => saveMachineType(p.machineId, type.typeId, { active: true }),
    onMutate: () => p.onError(''),
    onSuccess: p.refresh,
    onError: (error) => p.onError(error.message),
  });
  if (type.typeId === null && type.planId === null) return null;
  return (
    <RowButtons
      name={type.name}
      active={type.active}
      busy={flip.isPending || !online}
      onEdit={p.onEdit}
      onSwitch={switchOf(type, p.onLeaveOut, () => flip.mutate())}
    />
  );
}

type Props = { machineId: string; code: string; canPlan: boolean };

export function MachinePmTypes({ machineId, code, canPlan }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<MachinePmType | 'new' | null>(null);
  const [leaving, setLeaving] = useState<MachinePmType | null>(null);
  const [error, setError] = useState('');
  const refresh = useRefresh();
  const list = useQuery({
    queryKey: machineTypesKey(machineId),
    queryFn: () => listMachineTypes(machineId),
    retry: false,
  });
  const rows = list.data?.items ?? [];
  // A machine with its full PM alone has nothing here that the dates below do not say; a planner may still add a type.
  if (!list.data || (!canPlan && rows.length < 2)) return null;
  if (open) {
    const close = () => setOpen(null);
    return <Editor {...{ machineId, code, open, refresh }} onClose={close} />;
  }
  if (leaving)
    return (
      <LeaveOut {...{ machineId, code, refresh }} type={leaving} onClose={() => setLeaving(null)} />
    );
  const buttons = (type: MachinePmType) => (
    <PlannerButtons
      {...{ machineId, type, refresh }}
      onEdit={() => setOpen(type)}
      onLeaveOut={() => setLeaving(type)}
      onError={setError}
    />
  );
  return (
    <>
      <ErrorNotice error={error} />
      <TypesTable
        rows={rows}
        rowKey={(type) => type.typeId ?? type.name}
        title={t('pmtypes.machine.title')}
        sub={t('pmtypes.machine.sub')}
        aside={canPlan ? <AddButton onPress={setOpen} /> : null}
        second={{ label: t('pmtypes.machine.col'), cell: (type) => differsText(type, t) }}
        actions={canPlan ? buttons : undefined}
      />
    </>
  );
}

function AddButton({ onPress }: { onPress: (open: 'new') => void }) {
  const { t } = useTranslation();
  const press = () => onPress('new');
  return (
    <Button small onClick={press}>
      {t('pmtypes.machine.add')}
    </Button>
  );
}
