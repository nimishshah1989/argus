/* eslint-disable i18next/no-literal-string -- action ids only; every visible word comes from the model */
import { useState, type FormEvent } from 'react';
import type { OemCause } from '@uptimo/shared/oem-cause';
import { PageActions } from '../../../ui/v2/button.js';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { EngineTable, type TableModel } from '../../../ui/v2/domain/engine-table.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import { Field } from '../../../ui/v2/form-sheet.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { EntityShell } from '../entity/EntityShell.js';
import { numberIn } from '../figures/read.js';
import type { OemDecideWords, OemModel } from './model.js';
import { causeBars } from './cause-bars.js';
import { sheetsOf } from '../machines-register/sweep.js';

const OEM_FILE = 'oem-analytics';

/** What the screen asks of whoever holds the server: save one breakdown's cause; a refusal throws the server's words. */
export type OemActions = { onDecide?: (ticketId: string, cause: OemCause) => Promise<void> };

const PREFIX = 'cause:';
type Saved = Record<string, OemCause>;

/** The causes saved on this page show at once, before the engine's next run prints them. */
function withSaved(table: TableModel, saved: Saved, words: OemDecideWords | undefined): TableModel {
  if (!words || Object.keys(saved).length === 0) return table;
  const labelOf = (cause: OemCause) => words.causes.find((c) => c.value === cause)?.label ?? cause;
  const rows = table.rows.map((row) =>
    row.map((cell) => {
      const id = cell.action?.startsWith(PREFIX) ? cell.action.slice(PREFIX.length) : null;
      const cause = id === null ? undefined : saved[id];
      return cause ? { ...cell, text: labelOf(cause), sort: labelOf(cause) } : cell;
    }),
  );
  return { ...table, rows };
}

/** The picker in the right drawer: the four causes as a bar, the current one chosen; a refusal stays here in the server's words. */
function CauseForm(p: {
  words: OemDecideWords;
  ticketId: string;
  current: OemCause;
  onDecide: NonNullable<OemActions['onDecide']>;
  onDone: (ticketId: string, saved: OemCause | null) => void;
}) {
  const { words } = p;
  const [cause, setCause] = useState<string>(p.current);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await p.onDecide(p.ticketId, cause as OemCause);
      p.onDone(p.ticketId, cause as OemCause);
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : words.refused);
      setPending(false);
    }
  };
  return (
    <form className="v2-crud-form" aria-label={words.title} onSubmit={(e) => void save(e)}>
      <h2>{words.title}</h2>
      <p className="v2-crud-hint">{words.sub}</p>
      <Field
        field={{ name: 'cause', label: words.field, kind: 'choice', choices: words.causes }}
        value={cause}
        onChange={setCause}
      />
      {error ? (
        <p role="alert" className="v2-crud-hint">
          {error}
        </p>
      ) : null}
      <div className="v2-crud-actions">
        <button
          type="button"
          className="v2-btn v2-btn-ghost"
          onClick={() => p.onDone(p.ticketId, null)}
        >
          {words.back}
        </button>
        <button type="submit" className="v2-btn v2-btn-primary" disabled={pending}>
          {words.save}
        </button>
      </div>
    </form>
  );
}

const SavedNote = ({ text }: { text: string }) => (
  <p role="status" className="v2-sub v2-seg-gain">
    {text}
  </p>
);

/** Hours by make and model, stacked by whose side each cause is on; a cause saved here moves its hours at once. */
function CauseBars({ model, saved }: { model: OemModel; saved: Saved }) {
  const bars = model.causeBars;
  const spec = bars ? causeBars(bars.facts, saved, bars.words) : null;
  return spec && bars ? (
    <ChartCard spec={spec} sub={bars.words.sub} aria={bars.words.aria} numbers />
  ) : null;
}

/**
 * OEM analytics: the answer first (how many hours on young machines are the maker's or commissioning), the six
 * figures, then the young machines against their older peers, by make and model, the faults that repeat, and every
 * breakdown behind them. A supervisor, head, plant head or admin decides each breakdown's cause from its row (ADR 0051).
 */
export function OemView({
  model,
  nav,
  title,
  onDecide,
}: { model: OemModel; nav: NavItem[]; title: string } & OemActions) {
  const [picking, setPicking] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved>({});
  const [note, setNote] = useState(false);
  const decide = onDecide ? model.decide : undefined;
  const open = (action: string) => {
    if (!action.startsWith(PREFIX)) return;
    setNote(false);
    setPicking(action.slice(PREFIX.length));
  };
  // A save that lands after its drawer was closed (or another row opened) records the cause but leaves the drawer alone.
  const done = (ticketId: string, cause: OemCause | null) => {
    if (cause) {
      setSaved((before) => ({ ...before, [ticketId]: cause }));
      setNote(true);
    }
    setPicking((open) => (open === ticketId ? null : open));
  };
  const drawer =
    decide && onDecide && picking
      ? {
          id: `cause-${picking}`,
          label: decide.words.title,
          onClose: () => done(picking, null),
          content: (
            <CauseForm
              key={picking}
              words={decide.words}
              ticketId={picking}
              current={saved[picking] ?? decide.causes[picking] ?? 'undecided'}
              onDecide={onDecide}
              onDone={done}
            />
          ),
        }
      : null;
  return (
    <EntityShell nav={nav} title={title} drawer={drawer}>
      <OemExcel tables={model.tables} />
      <Verdict verdict={model.verdict} whyLabel={model.words.why} />
      <TileSet items={model.kpis.map((kpi) => ({ kpi, n: numberIn(kpi.value) ?? Number.NaN }))} />
      {note && decide ? <SavedNote text={decide.words.saved} /> : null}
      <CauseBars model={model} saved={saved} />
      {model.tables.map((table) => (
        <EngineTable
          key={table.id}
          table={withSaved(table, saved, decide?.words)}
          onAction={decide ? open : undefined}
        />
      ))}
      <SourceLine text={model.source} />
    </EntityShell>
  );
}

/** Every OEM table in one workbook, as the old OEM page's Export did (Bhaven's review row 66). */
function OemExcel({ tables }: { tables: readonly TableModel[] }) {
  if (tables.length === 0) return null;
  return (
    <PageActions>
      <DownloadExcel file={OEM_FILE} sheets={sheetsOf(tables)} />
    </PageActions>
  );
}
