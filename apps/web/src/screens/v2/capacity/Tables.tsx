/* eslint-disable i18next/no-literal-string -- column keys, tones, ids and option values only; every visible word goes through t() */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type {
  CapacityMachine,
  CapacityReply,
  SizeStep,
  StoppedMachine,
} from '@uptimo/shared/machine-specs';
import { DataTable, type Column, type TableWords } from '../../../ui/v2/data-table.js';
import { tierClass } from '../../../ui/v2/button.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { Panel } from '../../../ui/v2/panel.js';
import { machineChip } from '../figures/read.js';
import { modelPath } from './api.js';
import { lostShare, modelLines, sizeLabel, THIN, type ModelLine } from './model.js';

/** The three tables of Capacity by size (ADR 0280): breakdowns to fix first, the fleet by size, specs by model. */

type T = (key: string, values?: Record<string, string | number>) => string;

export function useWords(): { t: T; words: (title: string) => TableWords } {
  const { t: i18n } = useTranslation();
  const t: T = (key, values) => (values ? i18n(key, values) : i18n(key));
  const words = (title: string): TableWords => ({
    title,
    search: t('capacity.search'),
    showing: t('capacity.showing'),
    noResults: t('capacity.noResults'),
    open: t('capacity.open'),
  });
  return { t, words };
}

/** Chips past this many fold behind "+N more", so one breakdown with 50 backups is not a row a screen tall. */
const FOLDED_AFTER = 12;

export function Chips({
  machines,
  fold = false,
}: {
  machines: readonly CapacityMachine[];
  /** Fold a long list (the backups); a size's own machines are always all shown. */
  fold?: boolean;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const folded = fold && !all && machines.length > FOLDED_AFTER + 2;
  const shown = folded ? machines.slice(0, FOLDED_AFTER) : machines;
  return (
    <div className="v2-chips">
      {shown.map((m) => (
        <EntityChip key={m.id} {...machineChip(m.code, m.category ?? undefined)} />
      ))}
      {folded ? (
        <button
          type="button"
          className={`${tierClass('ghost', true)} v2-cap-more`}
          onClick={() => setAll(true)}
        >
          {t('capacity.backups.more', { count: machines.length - FOLDED_AFTER })}
        </button>
      ) : null}
    </div>
  );
}

const hours = (h: number): string => h.toLocaleString('en-IN', { maximumFractionDigits: 1 });
type ById = ReadonlyMap<string, CapacityMachine>;
const listed = (ids: readonly string[], byId: ById) => ids.flatMap((id) => byId.get(id) ?? []);

function stoppedColumns(t: T, byId: ById): Column<StoppedMachine>[] {
  const backups = (row: StoppedMachine) => {
    if (row.backupIds === null) return t('capacity.backups.unknown');
    if (row.backupIds.length === 0) return t('capacity.backups.none');
    return <Chips machines={listed(row.backupIds, byId)} fold />;
  };
  return [
    { key: 'ref', label: t('capacity.col.ticket'), cell: (r) => r.ref, sortBy: (r) => r.ref },
    {
      key: 'machine',
      label: t('capacity.col.machine'),
      cell: (r) => <Chips machines={listed([r.machineId], byId)} />,
    },
    {
      key: 'kind',
      label: t('capacity.col.kind'),
      cell: (r) => byId.get(r.machineId)?.category ?? '',
    },
    {
      key: 'since',
      label: t('capacity.col.since'),
      cell: (r) =>
        new Date(r.reportedAt).toLocaleString('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
          hourCycle: 'h23',
        }),
      sortBy: (r) => r.reportedAt,
    },
    {
      key: 'backups',
      label: t('capacity.col.backups'),
      cell: backups,
      sortBy: (r) => r.backupIds?.length ?? Number.MAX_SAFE_INTEGER,
    },
  ];
}

export function StoppedTable({ reply }: { reply: CapacityReply }) {
  const { t, words } = useWords();
  const byId = new Map(reply.machines.map((m) => [m.id, m]));
  return (
    <Panel title={t('capacity.first.title')} sub={t('capacity.first.sub')}>
      {reply.stopped.length === 0 ? (
        <p className="v2-sub">{t('capacity.first.none')}</p>
      ) : (
        <DataTable
          rows={reply.stopped}
          rowKey={(r) => r.ticketId}
          headed
          columns={stoppedColumns(t, byId)}
          filters={[]}
          text={(r) => `${r.ref} ${byId.get(r.machineId)?.code ?? ''}`}
          words={words(t('capacity.first.title'))}
        />
      )}
    </Panel>
  );
}

function hourColumns(t: T): Column<SizeStep>[] {
  const share = (s: SizeStep) => lostShare(s.breakdownHours + s.pmHours, s.availableHours);
  return [
    {
      key: 'bd',
      label: t('capacity.col.bd'),
      numeric: true,
      cell: (s) => hours(s.breakdownHours),
      sortBy: (s) => s.breakdownHours,
    },
    {
      key: 'pm',
      label: t('capacity.col.pm'),
      numeric: true,
      cell: (s) => hours(s.pmHours),
      sortBy: (s) => s.pmHours,
    },
    {
      key: 'lost',
      label: t('capacity.col.lost'),
      numeric: true,
      cell: (s) => (share(s) === null ? '–' : `${share(s)}%`),
      sortBy: (s) => share(s) ?? -1,
    },
  ];
}

function fleetColumns(t: T, byId: ById): Column<SizeStep>[] {
  const able = (s: SizeStep) =>
    s.ableIds.length <= THIN ? (
      <span className="v2-pill v2-pill-risk">
        {t('capacity.thin', { count: s.ableIds.length })}
      </span>
    ) : (
      String(s.ableIds.length)
    );
  return [
    {
      key: 'kind',
      label: t('capacity.col.kind'),
      cell: (s) => s.category || t('capacity.kind.none'),
      sortBy: (s) => s.category,
      group: (s) => s.category,
    },
    { key: 'size', label: t('capacity.col.size'), cell: (s) => sizeLabel(s.size, t) },
    { key: 'models', label: t('capacity.col.models'), cell: (s) => s.models.join(', ') },
    {
      key: 'machines',
      label: t('capacity.col.machines'),
      cell: (s) => <Chips machines={listed(s.machineIds, byId)} />,
    },
    {
      key: 'able',
      label: t('capacity.col.able'),
      numeric: true,
      cell: able,
      sortBy: (s) => s.ableIds.length,
    },
    ...hourColumns(t),
  ];
}

export function FleetTable({ reply }: { reply: CapacityReply }) {
  const { t, words } = useWords();
  const byId = new Map(reply.machines.map((m) => [m.id, m]));
  return (
    <Panel title={t('capacity.fleet.title')} sub={t('capacity.fleet.sub')}>
      {reply.steps.length === 0 ? (
        <p className="v2-sub">
          {t(reply.machines.length === 0 ? 'capacity.fleet.noMachines' : 'capacity.fleet.none')}
        </p>
      ) : (
        <DataTable
          rows={reply.steps}
          rowKey={(s) => `${s.category}|${JSON.stringify(s.size)}`}
          headed
          columns={fleetColumns(t, byId)}
          filters={[]}
          text={(s) => `${s.category} ${s.models.join(' ')}`}
          words={words(t('capacity.fleet.title'))}
        />
      )}
    </Panel>
  );
}

export function ModelsTable({ reply }: { reply: CapacityReply }) {
  const { t, words } = useWords();
  const navigate = useNavigate();
  const lines = modelLines(reply);
  const state = (line: ModelLine) =>
    line.state === 'partly'
      ? t('capacity.state.partly', { list: line.missing.map((k) => t(`spec.${k}`)).join(', ') })
      : t(`capacity.state.${line.state}`);
  return (
    <Panel title={t('capacity.models.title')} sub={t('capacity.models.sub')}>
      {/* No machine yet (a new company): say what fills the list, not the search's "Nothing matches" (29 Dec polish). */}
      {lines.length === 0 ? (
        <p className="v2-sub">{t('capacity.models.none')}</p>
      ) : (
        <DataTable
          rows={lines}
          rowKey={(l) => l.key || '-'}
          rowLabel={(l) => l.name || t('capacity.model.blank')}
          headed
          columns={[
            {
              key: 'model',
              label: t('capacity.col.model'),
              cell: (l) => l.name || t('capacity.model.blank'),
              sortBy: (l) => l.name,
            },
            {
              key: 'count',
              label: t('capacity.col.machines'),
              numeric: true,
              cell: (l) => String(l.machines.length),
              sortBy: (l) => l.machines.length,
            },
            { key: 'state', label: t('capacity.col.state'), cell: state, sortBy: (l) => l.state },
          ]}
          filters={[]}
          text={(l) => `${l.name} ${l.machines.map((m) => m.code).join(' ')}`}
          words={words(t('capacity.models.title'))}
          onOpen={(l) => {
            if (l.key !== '') void navigate(modelPath(l.key));
          }}
        />
      )}
    </Panel>
  );
}
