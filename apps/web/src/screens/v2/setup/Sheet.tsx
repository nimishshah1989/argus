import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { SETUP_SAMPLES, SETUP_TEMPLATES, type SetupTemplateStep } from '@uptimo/shared/setup';
import { onSheet, pastedGrid, type SetupSheet } from '@uptimo/shared/setup-sheet';
import { SETUP_WORKBOOK_STEPS } from '@uptimo/shared/setup-workbook';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { getMe } from '../../../api.js';
import { pageOf } from './model.js';
import { opensListPage } from './open-list.js';
import { getSetupSheet, saveSetupSheet } from './sheet-api.js';
import { afterSave, gridRows, pasteInto, setCell, withSpare, type GridRow } from './sheet-model.js';
import { getSetupProgress } from './workbook-api.js';

/** Uptimo's word on one row: saved, still a draft, or why it was refused. */
function Says({ row }: { row: GridRow }) {
  const { t } = useTranslation();
  if (row.failed)
    return <span className="v2-setup-says v2-setup-says-problem">{t('setupSheet.failed')}</span>;
  if (row.saving) return <span className="v2-setup-says">{t('setupSheet.saving')}</span>;
  if (row.dirty) return <span className="v2-setup-says">{t('setupSheet.draftHint')}</span>;
  if (row.state === 'empty') return null;
  return <span className={`v2-setup-says v2-setup-says-${row.state}`}>{row.message}</span>;
}

/** Moves the cursor to the cell `rows` down in the same column, the way Enter and the arrows do in Excel. */
function moveDown(e: KeyboardEvent<HTMLInputElement>, rows: number) {
  const cell = e.currentTarget;
  const target = cell
    .closest('tbody')
    ?.querySelector<HTMLInputElement>(
      `input[data-r="${Number(cell.dataset.r) + rows}"][data-c="${cell.dataset.c}"]`,
    );
  if (!target) return;
  e.preventDefault();
  target.focus();
}

function onKey(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key === 'Enter' || e.key === 'ArrowDown') moveDown(e, 1);
  else if (e.key === 'ArrowUp') moveDown(e, -1);
}

/** The rows of one tab, the cells typed and Uptimo's word on each; a row saves when the cursor leaves it. */
function useGrid(step: SetupTemplateStep, kept: Parameters<typeof gridRows>[0]) {
  const width = SETUP_TEMPLATES[step].length;
  const client = useQueryClient();
  const [rows, setRows] = useState(() => gridRows(kept, width));
  const latest = useRef(rows);
  latest.current = rows;

  const save = async (numbers: number[]) => {
    const sending = latest.current.filter((r) => numbers.includes(r.row) && (r.dirty || r.failed));
    if (!sending.length) return;
    const sent = sending.map((r) => r.row);
    setRows((all) =>
      all.map((r) => (sent.includes(r.row) ? { ...r, dirty: false, saving: true } : r)),
    );
    try {
      const back = await saveSetupSheet(step, {
        rows: sending.map((r) => ({ row: r.row, cells: r.cells })),
      });
      setRows((all) => withSpare(afterSave(all, sent, back.rows), width));
      void client.invalidateQueries({ queryKey: ['setup'] });
    } catch {
      setRows((all) =>
        all.map((r) => (sent.includes(r.row) ? { ...r, saving: false, failed: true } : r)),
      );
    }
  };

  // Rows typed into but never left are saved when the tab closes.
  useEffect(
    () => () => {
      const open = latest.current.filter((r) => r.dirty).map((r) => r.row);
      if (open.length) void save(open);
    },
    [],
  );

  return {
    rows,
    type: (index: number, col: number, value: string) =>
      setRows((all) => setCell(all, index, col, value)),
    paste: (index: number, col: number, text: string) => {
      const pasted = pasteInto(latest.current, { index, col }, pastedGrid(text), width);
      latest.current = pasted.rows;
      setRows(pasted.rows);
      void save(pasted.touched);
    },
    leave: (row: number) => void save([row]),
    more: () => setRows((all) => withSpare(all, width, 10)),
  };
}

/** The headings, each column's help, and the template's own example row (never saved). */
function GridHead({ step }: { step: SetupTemplateStep }) {
  const { t } = useTranslation();
  const columns = SETUP_TEMPLATES[step];
  const sample = SETUP_SAMPLES[step][0] ?? {};
  return (
    <>
      <thead>
        <tr>
          <th scope="col">{t('setupSheet.row')}</th>
          {columns.map((column) => (
            <th key={column.key} scope="col">
              {column.header}
              {column.required ? <span className="v2-setup-must"> *</span> : null}
            </th>
          ))}
          <th scope="col">{t('setupSheet.says')}</th>
        </tr>
      </thead>
      <tbody>
        <tr className="v2-setup-grid-help">
          <th scope="row" aria-hidden="true" />
          {columns.map((column) => (
            <td key={column.key}>{onSheet(column.help)}</td>
          ))}
          <td />
        </tr>
        <tr className="v2-setup-grid-example">
          <th scope="row">{t('setupSheet.eg')}</th>
          {columns.map((column) => (
            <td key={column.key}>{sample[column.key] ?? ''}</td>
          ))}
          <td>{t('setupSheet.example')}</td>
        </tr>
      </tbody>
    </>
  );
}

/** What a column offers as it is typed into: its fixed choices, or the codes the list it names has in Uptimo. */
const offered = (step: SetupTemplateStep, key: string, choices: SetupSheet['choices']) =>
  SETUP_TEMPLATES[step].find((c) => c.key === key)?.choices ?? choices[key] ?? [];

function Choices({ step, choices }: { step: SetupTemplateStep; choices: SetupSheet['choices'] }) {
  return (
    <>
      {SETUP_TEMPLATES[step].map((column) => {
        const values = offered(step, column.key, choices);
        return values.length ? (
          <datalist key={column.key} id={`setup-${step}-${column.key}`}>
            {values.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        ) : null;
      })}
    </>
  );
}

type Grid = ReturnType<typeof useGrid>;

/** One typed row: its number, a cell a column, and Uptimo's word. Leaving the row saves it. */
function SheetRow(p: {
  step: SetupTemplateStep;
  row: GridRow;
  index: number;
  grid: Grid;
  choices: SetupSheet['choices'];
}) {
  const { t } = useTranslation();
  const { row, index, grid } = p;
  const onLeave = (e: FocusEvent<HTMLTableRowElement>) => {
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
    grid.leave(row.row);
  };
  const onPaste = (e: ClipboardEvent<HTMLInputElement>, col: number) => {
    const text = e.clipboardData.getData('text/plain');
    if (!/[\t\n]/.test(text.replace(/\r?\n$/, ''))) return;
    e.preventDefault();
    grid.paste(index, col, text);
  };
  return (
    <tr onBlur={onLeave} data-state={row.state}>
      <th scope="row">{row.row}</th>
      {SETUP_TEMPLATES[p.step].map((column, col) => (
        <td key={column.key}>
          <input
            className="v2-setup-cell"
            aria-label={`${column.header}, ${t('setupSheet.row')} ${row.row}`}
            data-r={index}
            data-c={col}
            value={row.cells[col] ?? ''}
            list={
              offered(p.step, column.key, p.choices).length
                ? `setup-${p.step}-${column.key}`
                : undefined
            }
            inputMode={column.kind === 'number' ? 'decimal' : undefined}
            onChange={(e) => grid.type(index, col, e.target.value)}
            onPaste={(e) => onPaste(e, col)}
            onKeyDown={onKey}
          />
        </td>
      ))}
      <td>
        <Says row={row} />
      </td>
    </tr>
  );
}

/** Whether the grid is wider than its card, so the hint above it can say there is more to the right. */
function useWide() {
  const ref = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => setWide(box.scrollWidth > box.clientWidth + 1);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  return { ref, wide };
}

function SheetGrid({ step, sheet }: { step: SetupTemplateStep; sheet: SetupSheet }) {
  const { t } = useTranslation();
  const grid = useGrid(step, sheet.rows);
  const scroll = useWide();
  return (
    <>
      {scroll.wide ? (
        <p className="v2-crud-hint v2-setup-wide">
          {t('setupSheet.wide', { count: SETUP_TEMPLATES[step].length })}
        </p>
      ) : null}
      <div className="v2-setup-grid-scroll" ref={scroll.ref}>
        <table className="v2-table v2-setup-grid">
          <GridHead step={step} />
          <tbody>
            {grid.rows.map((row, index) => (
              <SheetRow
                key={row.row}
                step={step}
                row={row}
                index={index}
                grid={grid}
                choices={sheet.choices}
              />
            ))}
          </tbody>
        </table>
        <Choices step={step} choices={sheet.choices} />
      </div>
      <div className="v2-setup-actions">
        <Button tier="tertiary" onClick={grid.more}>
          {t('setupSheet.more')}
        </Button>
      </div>
      <p className="v2-crud-hint">{t('setupSheet.paste')}</p>
    </>
  );
}

/**
 * Rows the list holds that were not saved from this sheet (a file, the list's own page), with the way to see them, so
 * nobody types them again.
 */
function Elsewhere({ step, sheet }: { step: SetupTemplateStep; sheet: SetupSheet }) {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const saved = sheet.rows.filter((row) => row.state === 'saved').length;
  const count = sheet.inUptimo - saved;
  if (count <= 0) return null;
  return (
    <p className="v2-crud-hint">
      {t('setupSheet.elsewhere', { count })}{' '}
      {opensListPage(step, role) ? (
        <Link to={pageOf(step)} className="v2-link">
          {t('setupSheet.seeThem')}
        </Link>
      ) : null}
    </p>
  );
}

/**
 * The setup sheet (S90, ADR 0364): every setup list as a tab of an Excel-like grid inside Uptimo. Rows are kept on the
 * company's own server; a complete row goes through its list's own loader the moment it is left.
 */
export function SheetView({
  step,
  onStep,
}: {
  step: SetupTemplateStep;
  onStep: (step: SetupTemplateStep) => void;
}) {
  const { t } = useTranslation();
  const sheet = useQuery({
    queryKey: ['setup', 'sheet', step],
    queryFn: () => getSetupSheet(step),
  });
  const progress = useQuery({ queryKey: ['setup', 'progress'], queryFn: getSetupProgress });
  const name = t(`setup.step.${step}`);
  return (
    <div className="v2-crud v2-setup-sheet">
      <div className="v2-setup-sheet-head">
        <h2 className="v2-h2">{t('setupSheet.title')}</h2>
        {progress.data ? (
          <KeyPill text={t('setupSheet.done', { percent: progress.data.percent })} tone="neutral" />
        ) : null}
        <Link to="/settings/setup" className={tierClass('secondary')}>
          {t('setupSheet.back')}
        </Link>
      </div>
      <p className="v2-crud-hint">{t('setupSheet.lead')}</p>
      <div className="v2-page-tabs">
        <Segmented
          label={t('setupSheet.tabs')}
          options={SETUP_WORKBOOK_STEPS.map((key) => ({ key, label: t(`setup.step.${key}`) }))}
          value={step}
          onChange={onStep}
        />
      </div>
      <section className="v2-card v2-pad v2-setup-sheet-card" aria-label={name}>
        <div className="v2-card-head">
          <h3 className="v2-h3">{name}</h3>
          {sheet.data ? (
            <KeyPill
              text={t('setupSheet.inUptimo', { count: sheet.data.inUptimo })}
              tone={sheet.data.inUptimo ? 'gain' : 'neutral'}
            />
          ) : null}
        </div>
        {sheet.data ? <Elsewhere step={step} sheet={sheet.data} /> : null}
        {sheet.isError ? (
          <ErrorState onRetry={() => void sheet.refetch()} />
        ) : sheet.data ? (
          <SheetGrid key={step} step={step} sheet={sheet.data} />
        ) : (
          <Skeleton blocks={3} />
        )}
      </section>
    </div>
  );
}
