import { useEffect, useRef, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { defineResource, idempotencyKey } from '../../data/index.js';
import type {
  CrudBulkAction,
  CrudCtx,
  CrudRow,
  CrudSpec,
  Lookups,
} from '../../patterns/crud-spec.js';
import { Link } from 'react-router-dom';
import { Button } from './button.js';

/** The lists a spec's choices and rows draw on, read once and cached under each resource's key. */
export function useLookups<Row extends CrudRow>(spec: CrudSpec<Row>): Lookups {
  const entries = Object.entries(spec.lookups ?? {});
  const results = useQueries({
    queries: entries.map(([, source]) => ({
      queryKey: [source.key, 'lookup'],
      queryFn: async () => (await defineResource<unknown, unknown>(source).list()).items,
    })),
  });
  return Object.fromEntries(entries.map(([name], i) => [name, results[i]?.data ?? []]));
}

/** What a switch sends: never the reason, which a strict reply schema would refuse. */
export function switchBody<Row extends CrudRow>(
  spec: CrudSpec<Row>,
  row: Row,
  values: Record<string, string>,
): Record<string, unknown> {
  if (row.active)
    return {
      active: false,
      ...(spec.switchOff?.sendReason ? { reason: values.reason ?? '' } : {}),
    };
  const field = spec.switchOn?.field;
  return { active: true, ...(field ? { [field]: values[field] ?? '' } : {}) };
}

export interface BulkOutcome {
  done: number;
  failed: number;
  /** What the action counted besides rows (devices signed out). */
  extra: number;
  /** The action's own success line, when it has one. */
  doneKey?: string;
  /** The first refusal, in the server's words. */
  message?: string;
}

/** One action over the ticked rows: a refusal on one row does not stop the others. */
export async function runBulk<Row>(
  action: CrudBulkAction<Row>,
  rows: Row[],
  values: Record<string, string>,
): Promise<BulkOutcome> {
  let done = 0;
  let failed = 0;
  let extra = 0;
  let message: string | undefined;
  for (const row of rows) {
    try {
      const count = await action.run(row, values);
      if (typeof count === 'number') extra += count;
      done += 1;
    } catch (error) {
      failed += 1;
      message ??= error instanceof Error ? error.message : String(error);
    }
  }
  return { done, failed, extra, doneKey: action.doneKey, message };
}

/** The row's own fields first, then each field that has its own route, when it changed. */
export async function saveEdit<Row extends CrudRow>(
  spec: CrudSpec<Row>,
  row: Row,
  values: Record<string, string>,
  put: (body: Record<string, unknown>) => Promise<unknown>,
): Promise<void> {
  const apart = spec.separate ?? {};
  const own = Object.entries(values).filter(([k]) => !(k in apart));
  await put({ ...Object.fromEntries(own), active: row.active });
  for (const [name, send] of Object.entries(apart))
    if (name in values && values[name] !== String(row[name as keyof Row] ?? ''))
      await send(row.id, values[name]!);
}

/** The add/edit sheet: one idempotency key per opening, and the server's own refusal line. */
export function useSave<Row extends CrudRow>(
  spec: CrudSpec<Row>,
  io: {
    create: (v: { body: unknown; idempotencyKey?: string }) => Promise<unknown>;
    update: (v: { id: string; body: unknown }) => Promise<unknown>;
    refresh: () => Promise<unknown>;
  },
  t: TFunction,
) {
  const [sheet, setSheet] = useState<{
    row: Row | null;
    key: string;
    /** Values an add starts with (a link that names the machine, `?add=registers&machineId=…`). */
    initial?: Record<string, string>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function save(values: Record<string, string>): Promise<boolean> {
    setError(null);
    const row = sheet?.row;
    try {
      if (!row) await io.create({ body: values, idempotencyKey: sheet?.key });
      else await saveEdit(spec, row, values, (body) => io.update({ id: row.id, body }));
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t('kit.crud.error'));
      return false;
    } finally {
      if (row) await io.refresh();
    }
  }
  function open(row: Row | null, initial?: Record<string, string>): void {
    setError(null);
    setSheet({ row, key: idempotencyKey(), initial });
  }
  return { sheet, setSheet, error, setError, save, open };
}

/** The switch that asks first: a reason when switching off, a value (a password) when switching on. */
export function useSwitch<Row extends CrudRow>(
  spec: CrudSpec<Row>,
  update: (v: { id: string; body: unknown }) => Promise<unknown>,
  t: TFunction,
) {
  const [row, setRow] = useState<Row | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function submit(values: Record<string, string>): Promise<boolean> {
    if (!row) return false;
    setError(null);
    try {
      await update({ id: row.id, body: switchBody(spec, row, values) });
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t('kit.crud.error'));
      return false;
    }
  }
  return { row, setRow, error, submit };
}

/** The ticked rows and the one bulk action running over them. */
export function useBulk<Row extends CrudRow>(
  spec: CrudSpec<Row>,
  items: Row[],
  refresh: () => Promise<unknown>,
  t: TFunction,
) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // Rows ticked one step up open ticked here, once, when the list first arrives.
  const seeded = useRef(false);
  useEffect(() => {
    const ticked = spec.bulk?.ticked;
    if (seeded.current || !ticked || items.length === 0) return;
    seeded.current = true;
    setSelected(new Set(items.filter(ticked).map((item) => item.id)));
  }, [items, spec.bulk]);
  const [action, setAction] = useState<CrudBulkAction<Row> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<BulkOutcome | null>(null);
  function select(id: string, on: boolean): void {
    setSelected((previous) => {
      const next = new Set(previous);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  async function submit(values: Record<string, string>): Promise<boolean> {
    if (!action) return false;
    setError(null);
    setRunning(true);
    const rows = items.filter((item) => selected.has(item.id));
    const result = await runBulk(action, rows, values);
    setRunning(false);
    setOutcome(result);
    await refresh();
    if (result.failed === 0) {
      setSelected(new Set());
      return true;
    }
    setError(
      t('kit.crud.bulkRefused', {
        failed: result.failed,
        message: result.message ?? t('kit.crud.error'),
      }),
    );
    return false;
  }
  return { selected, select, action, setAction, error, setError, running, outcome, submit };
}

/** The bulk bar over a list: one secondary button per approved bulk action. */
export function BulkBar<Row extends CrudRow>({
  spec,
  count,
  onPick,
}: {
  spec: CrudSpec<Row>;
  count: number;
  onPick: (action: CrudBulkAction<Row>) => void;
}) {
  const { t } = useTranslation();
  if (!spec.bulk || count === 0) return null;
  return (
    <section aria-label={t('kit.crud.bulk')} className="v2-crud">
      <p className="v2-crud-hint">{t('kit.crud.selected', { count })}</p>
      <div className="v2-crud-actions">
        {spec.bulk.actions.map((action) => (
          <Button key={action.id} onClick={() => onPick(action)}>
            {t(action.labelKey)}
          </Button>
        ))}
      </div>
    </section>
  );
}

/** The ticked rows, in the list's order. */
export const picked = <Row extends CrudRow>(items: Row[], selected: ReadonlySet<string>): Row[] =>
  items.filter((item) => selected.has(item.id));

/** A bulk confirmation's words: the action's hint, then who it reaches and where they stand now. */
export function bulkNote<Row extends CrudRow>(
  action: CrudBulkAction<Row>,
  rows: Row[],
  ctx: CrudCtx,
): string | undefined {
  const words = [action.hintKey ? ctx.t(action.hintKey) : null, action.preview?.(rows, ctx)];
  return words.filter(Boolean).join(' ') || undefined;
}

type RowButtonProps<Row extends CrudRow> = {
  spec: CrudSpec<Row>;
  ctx: CrudCtx;
  row: Row;
  name: string;
  pending: boolean;
  onToggle: () => void;
};

/** The row's second button: its own page while it is on (`spec.open`), else its switch, else nothing. */
function SecondButton<Row extends CrudRow>(p: RowButtonProps<Row>) {
  const { spec, ctx, row, name } = p;
  const { t } = ctx;
  if (spec.open && row.active)
    return (
      <Link className="v2-btn v2-btn-ghost v2-btn-small v2-crud-open" to={spec.open.href(row)}>
        {t(spec.open.labelKey(row, ctx))}
      </Link>
    );
  if (spec.toggle === false) return null;
  const label = spec.toggle
    ? t(spec.toggle.labelKey, { name })
    : t(row.active ? 'kit.crud.switchOffRow' : 'kit.crud.switchOnRow', { name });
  if (spec.toggle)
    // A spec's own switch stays a real switch (v1's crud-list): its state is read, not guessed from a word.
    return (
      <button
        type="button"
        role="switch"
        className="v2-switch"
        aria-checked={spec.toggle.inverted ? !row.active : row.active}
        disabled={p.pending}
        aria-label={label}
        onClick={p.onToggle}
      >
        <span aria-hidden className="v2-switch-track" />
        {spec.toggle.wordKey ? (
          <span className="v2-switch-word">{t(spec.toggle.wordKey)}</span>
        ) : null}
      </button>
    );
  return (
    <button
      type="button"
      className="v2-btn v2-btn-ghost v2-btn-small v2-crud-open"
      disabled={p.pending}
      aria-label={label}
      onClick={p.onToggle}
    >
      {t(row.active ? 'kit.crud.switchOff' : 'kit.crud.switchOn')}
    </button>
  );
}

/** A row's buttons, in the table's action column at its right edge: Edit, then its page or its switch. */
export function RowButtons<Row extends CrudRow>(p: RowButtonProps<Row> & { onEdit: () => void }) {
  const { t } = p.ctx;
  const extra = p.spec.rowExtra?.(p.row, p.ctx) ?? null;
  if (p.spec.open?.only)
    return (
      <>
        {extra}
        <SecondButton {...p} />
      </>
    );
  return (
    <>
      {extra}
      <button
        type="button"
        className="v2-btn v2-btn-ghost v2-btn-small"
        aria-label={t('kit.crud.editRow', { name: p.name })}
        onClick={p.onEdit}
      >
        {t('kit.crud.edit')}
      </button>
      <SecondButton {...p} />
    </>
  );
}
