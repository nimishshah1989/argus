/* eslint-disable i18next/no-literal-string -- keys only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { isPmCheck, type PmTypeReply } from '@uptimo/shared/pm-types';
import type { PmSetupMachine, PmSetupReply } from '@uptimo/shared/pm-setup';
import { useOnline } from '../../../data/index.js';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { EmptyState, ErrorState, OfflineState, Skeleton } from '../../../ui/v2/screen-states.js';
import { getPmSetup, savePlan, savePmType, setupKey, TYPES_KEY } from './api.js';
import { PmTypeForm } from './Form.js';
import { everyText, minutesText } from './model.js';
import { RowButtons, type TypeRow } from './Rows.js';
import { cellText, lineOf } from './setup-model.js';
import type { SetupPm } from './Dates.js';
import { MachinesAndDates } from './Who.js';
import { UploadPanel } from '../setup/Upload.js';

/**
 * Settings > PM setup (ADR 0278, second addendum; Nimish, 23 Dec): one page per kind of machine. Its full PM and every
 * other PM it runs, each with how often, how long, who and its points; which machines have it and why the others do not;
 * and the day it comes next on each. Whoever plans PMs sets machines and dates; the admin keeps the PMs themselves.
 */
type SetupRow = TypeRow & {
  typeId: string | null;
  type: PmTypeReply | null;
  /** The full PM of a kind that has no plan of its own: each machine says how often and what. */
  perMachine?: boolean;
};
type Open = { what: 'edit'; row: SetupRow | null } | { what: 'machines'; row: SetupRow } | null;

const isCheck = (row: SetupRow): boolean => row.typeId !== null && isPmCheck(row);

/** How often the full PM comes round on a kind with no plan of its own: what all its machines share, or nothing. */
function sharedDays(machines: readonly PmSetupMachine[]): number | null {
  const days = new Set(machines.map((machine) => lineOf(machine, null)?.ownDays ?? null));
  return days.size === 1 ? [...days][0]! : null;
}

function rowsOf(setup: PmSetupReply, t: TFunction): SetupRow[] {
  const { full } = setup;
  const hasFull = full !== null || setup.machines.some((one) => lineOf(one, null));
  const first: SetupRow = {
    ...{ typeId: null, type: null, active: true, name: t('pmtypes.machine.full') },
    ...{ doneBy: 'maintenance', askProduction: true },
    intervalDays: full ? full.intervalDays : sharedDays(setup.machines),
    standardMinutes: full?.standardMinutes ?? null,
    checklist: full?.checklist ?? [],
    ...(full ? {} : { perMachine: true }),
  };
  return [
    ...(hasFull ? [first] : []),
    // The most frequent first, so a kind reads daily, weekly, monthly, half yearly.
    ...[...setup.types]
      .sort((a, b) => a.intervalDays - b.intervalDays || a.name.localeCompare(b.name))
      .map((type) => ({ ...type, typeId: type.id, type })),
  ];
}

/** "42 of 45 machines": how many machines of the kind have the PM. */
function haveIt(machines: readonly PmSetupMachine[], typeId: string | null, t: TFunction): string {
  const lines = machines.map((machine) => lineOf(machine, typeId));
  const on = lines.filter((line) => line?.active).length;
  return t('pmsetup.have', { on, count: machines.length });
}

const setupPm = (row: SetupRow): SetupPm => ({
  ...{ typeId: row.typeId, name: row.name, check: isCheck(row) },
  intervalDays: row.intervalDays,
  standardMinutes: row.standardMinutes,
});

type PartProps = { setup: PmSetupReply; rows: SetupRow[]; onOpen: (open: Open) => void };

function RowActions({ setup, row, onOpen }: Omit<PartProps, 'rows'> & { row: SetupRow }) {
  const { t } = useTranslation();
  const online = useOnline();
  const client = useQueryClient();
  const flip = useMutation({
    mutationFn: () => savePmType(row.typeId, { active: !row.active }),
    onSuccess: () => client.invalidateQueries({ queryKey: TYPES_KEY }),
  });
  const canEdit = setup.canEditTypes && (row.typeId !== null || setup.full !== null);
  return (
    <span className="v2-crud-row-actions">
      {row.active ? (
        <button
          type="button"
          className={tierClass('ghost', true)}
          aria-label={t('pmsetup.who.title', { name: row.name })}
          onClick={() => onOpen({ what: 'machines', row })}
        >
          {t('pmsetup.who.open')}
        </button>
      ) : null}
      {canEdit ? (
        <RowButtons
          name={row.name}
          active={row.active}
          busy={flip.isPending || !online}
          onEdit={() => onOpen({ what: 'edit', row })}
          onSwitch={row.typeId === null ? undefined : () => flip.mutate()}
        />
      ) : null}
      <ErrorNotice error={flip.error instanceof Error ? flip.error.message : ''} />
    </span>
  );
}

/** How often, how many points, how long and who, in one line under the PM's name. */
function factsOf(row: SetupRow, t: TFunction): string {
  const points = row.perMachine
    ? t('pmsetup.perMachine')
    : t('pmtypes.points', { count: row.checklist.length });
  return [
    row.active ? null : t('pmsetup.off'),
    row.perMachine && row.intervalDays === null
      ? t('pmsetup.perMachine.every')
      : everyText(row.intervalDays, t),
    points,
    row.standardMinutes === null ? null : minutesText(row.standardMinutes, t),
    t(`pmtypes.doneBy.${row.doneBy}`),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The PMs of the kind: the full one, then its other types. */
function PmsCard({ setup, rows, onOpen }: PartProps) {
  const { t } = useTranslation();
  const title = t('pmsetup.pms.title', { category: setup.category ?? '' });
  return (
    <section className="v2-card v2-ptype-pms" aria-label={title}>
      <div className="v2-card-head">
        <div>
          <h2 className="v2-h3">{title}</h2>
          <p className="v2-sub">{t('pmsetup.pms.sub')}</p>
        </div>
        {setup.canEditTypes ? (
          <Button primary onClick={() => onOpen({ what: 'edit', row: null })}>
            {t('pmtypes.add')}
          </Button>
        ) : null}
      </div>
      <ul>
        {rows.map((row) => (
          <li key={row.typeId ?? 'full'}>
            <div>
              <strong>{row.name}</strong>
              <span className="v2-crud-sub">{factsOf(row, t)}</span>
            </div>
            <span>{haveIt(setup.machines, row.typeId, t)}</span>
            <RowActions {...{ setup, row, onOpen }} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every machine of the kind, with the next date of each of its PMs. */
function MachinesCard({ setup, rows }: Omit<PartProps, 'onOpen'>) {
  const { t } = useTranslation();
  const category = setup.category ?? undefined;
  const columns: Column<PmSetupMachine>[] = [
    {
      key: 'code',
      label: t('pmsetup.col.machine'),
      sortBy: (m) => m.code,
      cell: (m) => <EntityChip kind="machine" id={m.id} label={m.code} category={category} />,
    },
    ...rows
      .filter((row) => row.active)
      .map((row) => ({
        key: row.typeId ?? 'full',
        label: row.name,
        sortBy: (m: PmSetupMachine) => lineOf(m, row.typeId)?.nextOn ?? '9999',
        cell: (m: PmSetupMachine) =>
          cellText(lineOf(m, row.typeId), { today: setup.today, check: isCheck(row) }, t),
      })),
  ];
  return (
    <DataTable
      rows={setup.machines}
      rowKey={(machine) => machine.id}
      columns={columns}
      filters={[]}
      text={(machine) => machine.code}
      words={{
        title: t('pmsetup.machines.title'),
        sub: t('pmsetup.machines.sub'),
        search: t('pmsetup.machines.search'),
        showing: t('v2m.showing'),
        noResults: t('v2m.noResults'),
      }}
    />
  );
}

/** The kinds of machine, the biggest first; the chosen one is pressed. */
function KindPick(p: { setup: PmSetupReply; onPick: (category: string) => void }): ReactNode {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('pmsetup.kind')} className="v2-ptype-kinds">
      {p.setup.kinds.map((kind) => (
        <button
          key={kind.name}
          type="button"
          className="v2-btn v2-btn-ghost"
          aria-pressed={kind.name === p.setup.category}
          onClick={() => p.onPick(kind.name)}
        >
          {t('pmtypes.category', { name: kind.name, count: kind.machines })}
        </button>
      ))}
    </div>
  );
}

/** The form of the full PM's kind plan, of one type, or of a new type for this kind. */
function EditPm({
  setup,
  row,
  refresh,
  onClose,
}: {
  setup: PmSetupReply;
  row: SetupRow | null;
  refresh: () => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isFull = row !== null && row.typeId === null;
  return (
    <PmTypeForm
      type={row}
      title={row ? t('kit.crud.editTitle', { name: row.name }) : t('pmtypes.add')}
      start={row || !setup.category ? undefined : { categories: [setup.category] }}
      forCategories={!isFull}
      fullPm={isFull}
      save={async (body) => {
        if (isFull) await savePlan(setup.full!.planId, body);
        else await savePmType(row?.typeId ?? null, body);
        await refresh();
      }}
      onClose={onClose}
    />
  );
}

export function PmTypesView() {
  const { t } = useTranslation();
  const online = useOnline();
  const client = useQueryClient();
  const [kind, setKind] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const query = useQuery({
    queryKey: setupKey(kind),
    queryFn: () => getPmSetup(kind),
    placeholderData: (before) => before,
  });
  const setup = query.data;
  if (!setup) {
    const retry = () => void query.refetch();
    if (!query.error) return <Skeleton />;
    return online ? <ErrorState onRetry={retry} /> : <OfflineState onRetry={retry} />;
  }
  const refresh = () =>
    Promise.all(
      [TYPES_KEY, ['pm-plans'], ['pm-dates']].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
  const close = () => setOpen(null);
  if (open?.what === 'edit')
    return <EditPm {...{ setup, refresh }} row={open.row} onClose={close} />;
  if (open?.what === 'machines')
    return (
      <MachinesAndDates
        pm={setupPm(open.row)}
        machines={setup.machines}
        category={setup.category ?? ''}
        today={setup.today}
        onSaved={refresh}
        onClose={close}
      />
    );
  if (setup.category === null) return <EmptyState text={t('pmsetup.empty')} />;
  const rows = rowsOf(setup, t);
  return (
    <div className="v2-crud">
      <h2 className="v2-h2">{t('pmsetup.title')}</h2>
      <p className="v2-sub">{t('pmsetup.sub')}</p>
      <KindPick setup={setup} onPick={setKind} />
      <PmsCard {...{ setup, rows }} onOpen={setOpen} />
      <MachinesCard {...{ setup, rows }} />
      <div className="v2-upload-pair">
        <UploadPanel step="pm-types" named />
        <UploadPanel step="pm-checklists" named />
      </div>
    </div>
  );
}
