/* eslint-disable i18next/no-literal-string -- keys, prop values and typed unions only; every visible word goes through t() */
import { useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getConfig } from '../../api.js';
import { ApiError, defineResource, useOnline } from '../../data/index.js';
import type {
  CrudBulkAction,
  CrudCtx,
  CrudLook,
  CrudRow,
  CrudSpec,
} from '../../patterns/crud-spec.js';
import {
  BulkBar,
  bulkNote,
  picked,
  RowButtons,
  useBulk,
  useLookups,
  useSave,
  useSwitch,
} from './crud-actions.js';
import { useAddLink } from './crud-add-link.js';
import {
  chipsOf,
  scopedItems,
  selectsOf,
  sheetFields,
  switchFields,
  type FormField,
} from './crud-model.js';
import { DataTable, type Column } from './data-table.js';
import { FormSheet } from './form-sheet.js';
import { EmptyState, ErrorState, OfflineState, Skeleton } from './screen-states.js';
import { KeyPill } from './key-pill.js';

function useCrud<Row extends CrudRow>(spec: CrudSpec<Row>) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const resource = useMemo(() => defineResource<unknown, Row>(spec), [spec]);
  const lookups = useLookups(spec);
  const list = resource.useList();
  const create = resource.useCreate();
  const update = resource.useUpdate();
  const items = scopedItems(spec, list.data);
  const refresh = () => client.invalidateQueries({ queryKey: [spec.key] });
  const saving = useSave(
    spec,
    { create: (v) => create.mutateAsync(v), update: (v) => update.mutateAsync(v), refresh },
    t,
  );
  const sw = useSwitch(spec, (v) => update.mutateAsync(v), t);
  const bulk = useBulk(spec, items, refresh, t);
  const valuesOf = (row: Row): Record<string, string> =>
    Object.fromEntries(spec.fields.map((f) => [f.name, String(row[f.name as keyof Row] ?? '')]));

  /** A switch with a reason or a value first opens its sheet; the rest flip in place. */
  async function toggle(row: Row): Promise<void> {
    saving.setError(null);
    if (switchFields(spec, row, t)) {
      sw.setRow(row);
      return;
    }
    try {
      await update.mutateAsync({ id: row.id, body: { ...valuesOf(row), active: !row.active } });
    } catch (failure) {
      // The server's own words for a refusal, or the generic line.
      saving.setError(failure instanceof ApiError ? failure.message : t('kit.crud.error'));
    }
  }
  return { list, items, lookups, saving, create, update, sw, bulk, valuesOf, toggle };
}
type Crud<Row extends CrudRow> = ReturnType<typeof useCrud<Row>>;
type PageProps<Row extends CrudRow> = { spec: CrudSpec<Row>; c: Crud<Row>; ctx: CrudCtx };

const textOf = <Row extends CrudRow>(row: Row, name: string) =>
  String(row[name as keyof Row] ?? '');
/** A row's name: its look's title, else its first field. */
const nameIn = <Row extends CrudRow>({ spec, ctx }: PageProps<Row>, row: Row) =>
  spec.look?.(row, ctx).title ?? textOf(row, spec.fields[0]!.name);

/** The row's name; with a page of its own (`spec.open`), the name opens it too, so every row opens by its name. */
function FirstCell(p: { look?: CrudLook; text: string; href?: string }) {
  const { look } = p;
  if (!look) return <>{p.text}</>;
  return (
    <>
      {look.lead}
      <strong>
        {p.href ? (
          <Link className="v2-crud-name" to={p.href}>
            {look.title}
          </Link>
        ) : (
          look.title
        )}
      </strong>
      {look.sub ? (
        <span className="v2-crud-sub" data-repeats={look.subRepeats ? '' : undefined}>
          {look.sub}
        </span>
      ) : null}
      {look.chip}
      {look.tag}
    </>
  );
}

/** A row's On or Off as the shared state label, not a bare grey word (design sweep, 29 Dec). */
function OnOff({ active }: { active: boolean }) {
  const { t } = useTranslation();
  return (
    <KeyPill tone={active ? 'gain' : 'neutral'} text={t(active ? 'kit.crud.on' : 'kit.crud.off')} />
  );
}

/** The list's columns: ticks (bulk), the name, the spec's columns or fields, the status, the row's buttons. */
function columnsOf<Row extends CrudRow>(p: PageProps<Row>): Column<Row>[] {
  const { spec, c, ctx } = p;
  const { t } = ctx;
  const first = spec.fields[0]!;
  const cols: Column<Row>[] = [];
  if (spec.bulk)
    cols.push({
      key: 'select',
      // No word over the ticks (29 Dec): each box names its row ("Select Asha"), so the column is as wide as a box.
      label: '',
      cell: (r) => (
        <input
          type="checkbox"
          aria-label={t('kit.crud.selectRow', { name: nameIn(p, r) })}
          checked={c.bulk.selected.has(r.id)}
          onChange={(e) => c.bulk.select(r.id, e.target.checked)}
        />
      ),
    });
  cols.push({
    key: first.name,
    label: t(first.labelKey),
    sortBy: (r) => nameIn(p, r),
    cell: (r) => (
      <FirstCell
        look={spec.look?.(r, ctx)}
        text={textOf(r, first.name)}
        href={spec.open?.href(r)}
      />
    ),
  });
  const rest: Column<Row>[] = spec.look
    ? (spec.columns ?? []).map((col, i) => ({
        key: `col${i}`,
        label: t(col.labelKey),
        cell: (r) => col.cell(r, ctx),
        sortBy: col.sortKey && ((r) => col.sortKey!(r, ctx)),
        group: col.group && ((r) => col.group!(r, ctx)),
      }))
    : spec.fields.slice(1).map((f) => ({
        key: f.name,
        label: t(f.labelKey),
        cell: (r) => textOf(r, f.name),
        sortBy: (r) => textOf(r, f.name),
      }));
  // No On/Off column for a list whose rows cannot be switched off (toggle: false, the machines), one whose switch is a
  // flag of its own (groups: "Hide", their Shown column says it) or one with its own page per row (29 Dec sweeps).
  const onOff: Column<Row>[] =
    spec.toggle !== undefined || spec.open
      ? []
      : [
          {
            key: 'status',
            label: t('kit.crud.status'),
            cell: (r) => <OnOff active={r.active} />,
          },
        ];
  return [...cols, ...rest, ...onOff];
}

/** The column the list opens sorted on (`CrudColumn.initialSort`), keyed as `columnsOf` keys it. */
function initialSortOf<Row extends CrudRow>(spec: CrudSpec<Row>) {
  const at = spec.look ? (spec.columns ?? []).findIndex((col) => col.initialSort) : -1;
  const dir = at < 0 ? undefined : spec.columns![at]!.initialSort;
  return dir ? { key: `col${at}`, dir } : undefined;
}

function CrudList<Row extends CrudRow>(p: PageProps<Row>) {
  const { spec, c, ctx } = p;
  const { t } = ctx;
  const online = useOnline();
  const retry = () => void c.list.refetch();
  if (c.list.error && c.list.data === undefined)
    return online ? <ErrorState onRetry={retry} /> : <OfflineState onRetry={retry} />;
  if (c.list.data === undefined) return <Skeleton />;
  if (c.items.length === 0) return <EmptyState text={t(spec.emptyKey)} />;
  return (
    <DataTable
      rows={c.items}
      rowKey={(r) => r.id}
      columns={columnsOf(p)}
      initialSort={initialSortOf(spec)}
      headed
      filters={chipsOf(spec, c.items, ctx)}
      selects={spec.selects ? selectsOf(spec, ctx) : undefined}
      action={(r) => (
        <RowButtons
          spec={spec}
          ctx={ctx}
          row={r}
          name={nameIn(p, r)}
          pending={c.update.isPending}
          onEdit={() => c.saving.open(r)}
          onToggle={() => void c.toggle(r)}
        />
      )}
      text={(r) => spec.search?.text(r, ctx) ?? textOf(r, spec.fields[0]!.name)}
      words={{
        title: t(spec.titleKey),
        search: spec.search ? t(spec.search.labelKey) : '',
        showing: t('v2m.showing'),
        noResults: t('v2m.noResults'),
        open: t('kit.crud.edit'),
      }}
    />
  );
}

function SaveSheet<Row extends CrudRow>(
  p: PageProps<Row> & { add: string; row: Row | null; sheetKey: string },
) {
  const { spec, c, ctx, row } = p;
  const { t } = ctx;
  return (
    <FormSheet
      key={p.sheetKey}
      open
      onOpenChange={(o) => o || c.saving.setSheet(null)}
      title={row ? t('kit.crud.editTitle', { name: nameIn(p, row) }) : p.add}
      submitLabel={t('kit.crud.save')}
      fields={sheetFields(spec, row, ctx)}
      initial={row ? c.valuesOf(row) : (c.saving.sheet?.initial ?? {})}
      note={spec.note ? (values) => spec.note!(values, row, ctx) : undefined}
      footnote={spec.footnoteKey ? t(spec.footnoteKey) : undefined}
      offlineAllowed={false}
      pending={c.create.isPending || c.update.isPending}
      error={c.saving.error}
      onSubmit={c.saving.save}
    />
  );
}

function SwitchSheet<Row extends CrudRow>(p: PageProps<Row> & { row: Row; fields: FormField[] }) {
  const { spec, c, row } = p;
  const { t } = p.ctx;
  const config = row.active ? spec.switchOff : spec.switchOn;
  const name = nameIn(p, row);
  return (
    <FormSheet
      key={row.id}
      open
      onOpenChange={(o) => o || c.sw.setRow(null)}
      title={t(row.active ? 'kit.crud.switchOffRow' : 'kit.crud.switchOnRow', { name })}
      submitLabel={t(row.active ? 'kit.crud.switchOff' : 'kit.crud.switchOn')}
      fields={p.fields}
      description={config?.hintKey ? t(config.hintKey) : t('kit.crud.reasonHint')}
      offlineAllowed={false}
      pending={c.update.isPending}
      error={c.sw.error}
      onSubmit={c.sw.submit}
    />
  );
}

function BulkSheet<Row extends CrudRow>(p: PageProps<Row> & { action: CrudBulkAction<Row> }) {
  const { c, ctx, action } = p;
  const { t } = ctx;
  const extra = action.field
    ? [
        {
          name: action.field.name,
          label: t(action.field.labelKey),
          kind: 'choice' as const,
          choices: action.field.choices?.(ctx),
        },
      ]
    : [];
  return (
    <FormSheet
      key={action.id}
      open
      onOpenChange={(o) => o || c.bulk.setAction(null)}
      title={t(action.titleKey, { count: c.bulk.selected.size })}
      submitLabel={t(action.labelKey)}
      fields={[
        { name: 'reason', label: t('kit.crud.reason'), required: true, multiline: true },
        ...extra,
      ]}
      description={bulkNote(action, picked(c.items, c.bulk.selected), ctx)}
      offlineAllowed={false}
      pending={c.bulk.running}
      error={c.bulk.error}
      onSubmit={c.bulk.submit}
    />
  );
}

/** The one sheet that is open: add/edit, then switch, then bulk; the drawer holds one thing at a time. */
function Sheets<Row extends CrudRow>(p: PageProps<Row> & { add: string }) {
  const { spec, c } = p;
  const sheet = c.saving.sheet;
  if (sheet && (spec.addable !== false || sheet.row))
    return <SaveSheet {...p} row={sheet.row} sheetKey={sheet.key} />;
  const fields = c.sw.row && switchFields(spec, c.sw.row, p.ctx.t);
  if (c.sw.row && fields) return <SwitchSheet {...p} row={c.sw.row} fields={fields} />;
  return c.bulk.action ? <BulkSheet {...p} action={c.bulk.action} /> : null;
}

/** A settings page generated from one `CrudSpec`, the kit's look: list, add, edit, switch off and on; never delete. */
export function CrudPage<Row extends CrudRow>({
  spec,
  lead,
  tools,
}: {
  spec: CrudSpec<Row>;
  /** The page's takeaway, drawn under its heading. */
  lead?: ReactNode;
  /** Drawn in place of the Add button, given its opener, so Add one sits beside Upload (S83). */
  tools?: (add: { label: string; open: () => void }) => ReactNode;
}): ReactNode {
  const { t } = useTranslation();
  const c = useCrud(spec);
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const ctx: CrudCtx = { lookups: c.lookups, t, timeZone: config.data?.timeZone };
  const add = t(spec.addKey ?? 'kit.crud.add');
  const outcome = c.bulk.outcome;
  useAddLink(spec, c.saving.open);
  return (
    <div className="v2-crud">
      {/* The page heads itself, so an empty list keeps its heading; the table under it does not repeat it. */}
      <h2 className="v2-h2">{t(spec.titleKey)}</h2>
      {lead}
      {spec.introKey ? <p className="v2-crud-hint">{t(spec.introKey)}</p> : null}
      {tools ? (
        <div className="v2-crud-tools">
          {tools({ label: add, open: () => c.saving.open(null) })}
        </div>
      ) : spec.addable !== false ? (
        <button type="button" className="v2-btn v2-btn-primary" onClick={() => c.saving.open(null)}>
          {add}
        </button>
      ) : null}
      {!c.saving.sheet && c.saving.error ? (
        <p role="alert" className="v2-crud-hint">
          {c.saving.error}
        </p>
      ) : null}
      <CrudList spec={spec} c={c} ctx={ctx} />
      {spec.bulk ? (
        <BulkBar
          spec={spec}
          count={c.bulk.selected.size}
          onPick={(action) => {
            c.bulk.setError(null);
            c.bulk.setAction(action);
          }}
        />
      ) : null}
      {outcome ? (
        <p role="status" className="v2-crud-hint">
          {t(outcome.doneKey ?? 'kit.crud.bulkDone', {
            done: outcome.done,
            count: outcome.done + outcome.failed,
            extra: outcome.extra,
          })}
        </p>
      ) : null}
      <Sheets spec={spec} c={c} ctx={ctx} add={add} />
    </div>
  );
}
