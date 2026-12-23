import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { everyText, minutesText, type TypeFacts } from './model.js';

/** A PM type as a row says it, in the company's list and on a machine's page alike. */
export type TypeRow = TypeFacts & { active: boolean };

/** The Edit button and the switch of one row, named for its type so a screen reader can tell the rows apart. */
export function RowButtons(p: {
  name: string;
  active: boolean;
  busy: boolean;
  onEdit: () => void;
  /** Left out where the row cannot be switched off: a machine always has its full PM. */
  onSwitch?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <span className="v2-crud-row-actions">
      <button
        type="button"
        className="v2-btn v2-btn-ghost"
        aria-label={t('kit.crud.editRow', { name: p.name })}
        onClick={p.onEdit}
      >
        {t('kit.crud.edit')}
      </button>
      {p.onSwitch ? (
        <button
          type="button"
          className="v2-btn v2-btn-ghost"
          disabled={p.busy}
          aria-label={t(p.active ? 'kit.crud.switchOffRow' : 'kit.crud.switchOnRow', {
            name: p.name,
          })}
          onClick={p.onSwitch}
        >
          {t(p.active ? 'kit.crud.switchOff' : 'kit.crud.switchOn')}
        </button>
      ) : null}
    </span>
  );
}

/** The type, and under it how many points it has and whether it is switched off. */
function NameCell({ type }: { type: TypeRow }) {
  const { t } = useTranslation();
  const points = t('pmtypes.points', { count: type.checklist.length });
  return (
    <>
      <strong>{type.name}</strong>
      <span className="v2-crud-sub">
        {type.active ? points : t('pmtypes.offPoints', { points })}
      </span>
    </>
  );
}

type TableProps<R> = {
  rows: R[];
  rowKey: (row: R) => string;
  title: string;
  sub?: string;
  aside?: ReactNode;
  /** What the second column says: the machine categories, or what this machine does differently. */
  second: { label: string; cell: (row: R) => string };
  actions?: (row: R) => ReactNode;
};

function columnsOf<R extends TypeRow>(p: TableProps<R>, t: TFunction): Column<R>[] {
  const columns: Column<R>[] = [
    {
      key: 'name',
      label: t('pmtypes.field.name'),
      sortBy: (r) => r.name,
      cell: (r) => <NameCell type={r} />,
    },
    { key: 'second', label: p.second.label, prose: true, cell: p.second.cell },
    {
      key: 'every',
      label: t('pmtypes.field.every'),
      sortBy: (r) => r.intervalDays ?? 0,
      cell: (r) => everyText(r.intervalDays, t),
    },
    {
      key: 'minutes',
      label: t('pmtypes.col.minutes'),
      sortBy: (r) => r.standardMinutes ?? 0,
      cell: (r) => minutesText(r.standardMinutes, t),
    },
    {
      key: 'who',
      label: t('pmtypes.field.doneBy'),
      sortBy: (r) => r.doneBy,
      cell: (r) => t(`pmtypes.doneBy.${r.doneBy}`),
    },
  ];
  if (p.actions)
    columns.push({ key: 'actions', label: t('kit.crud.actions'), cell: (r) => p.actions?.(r) });
  return columns;
}

export function TypesTable<R extends TypeRow>(p: TableProps<R>) {
  const { t } = useTranslation();
  return (
    <DataTable
      rows={p.rows}
      rowKey={p.rowKey}
      columns={columnsOf(p, t)}
      filters={[]}
      aside={p.aside}
      text={(r) => r.name}
      words={{
        title: p.title,
        sub: p.sub,
        search: t('pmtypes.search'),
        showing: t('v2m.showing'),
        noResults: t('v2m.noResults'),
      }}
    />
  );
}
