import type { PoolClient } from 'pg';
import readXlsxFile from 'read-excel-file/node';
import {
  SETUP_FILLED_STEPS,
  SETUP_LISTS,
  SETUP_PER_MACHINE,
  SETUP_TEMPLATES,
  type SetupListSource,
  type SetupTemplateStep,
} from '@uptimo/shared';
import { cellXml, columnName, escapeXml, zip } from '@uptimo/shared/xlsx';
import { settingsWriter, type SettingsPath } from '../../plant/index.js';
import { STEP_NAMES } from './file.js';

/**
 * The template a plant downloads (S83, ADR 0346): its headings, a dropdown on every column that picks from a fixed
 * choice or from the plant's own lists, and, where the step lists machines, one row per machine already filled with
 * its code locked. The lists sit on a hidden last sheet, so the upload still reads the first sheet alone.
 */

export type PlantLists = Record<SetupListSource, readonly string[]>;
export type MachineRow = { code: string; category: string };

const LIST_PATHS: Record<Exclude<SetupListSource, 'machineTypes'>, [SettingsPath, string]> = {
  segments: ['segments', 'code'],
  groups: ['groups', 'code'],
  machines: ['machines', 'code'],
  shifts: ['shifts', 'code'],
  pmTypes: ['settings/pm-types', 'name'],
};

const names = (rows: Record<string, unknown>[], field: string): string[] =>
  [...new Set(rows.map((row) => String(row[field] ?? '').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true }),
  );

/** What the plant has saved that a template's dropdowns offer, and its machines for the one-row-each templates. */
export async function plantLists(
  tx: PoolClient,
): Promise<{ lists: PlantLists; machines: MachineRow[] }> {
  const live = async (path: SettingsPath) =>
    (await settingsWriter(path).list(tx)).filter((row) => row.active !== false);
  const entries = await Promise.all(
    Object.entries(LIST_PATHS).map(
      async ([source, [path, field]]) => [source, names(await live(path), field)] as const,
    ),
  );
  const machineRows = await live('machines');
  const machines = names(machineRows, 'code').map((code) => ({
    code,
    category: String(machineRows.find((m) => m.code === code)?.category ?? ''),
  }));
  const lists: PlantLists = {
    ...(Object.fromEntries(entries) as Record<string, readonly string[]> as PlantLists),
    machineTypes: names(machineRows, 'category'),
  };
  return { lists, machines };
}

/** The hidden sheet holding the dropdowns' lists; a file that has it came from this template. */
/** The hidden sheet the dropdowns read. Files downloaded before 29 Dec call it by its old name, still accepted. */
const LISTS = 'Dropdown lists';
const TEMPLATE_SHEETS = [LISTS, 'Argus lists'];

/** Whether an uploaded workbook is a downloaded template (it still has the hidden lists sheet). */
export async function isPlantTemplate(bytes: Buffer): Promise<boolean> {
  try {
    return (await readXlsxFile(bytes)).some((sheet) => TEMPLATE_SHEETS.includes(sheet.sheet));
  } catch {
    return false;
  }
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
/** Room for the rows a plant fills in by hand, under the ones the template lists. */
const ROOM = 2000;
/** Cell looks: 0 the heading (locked, as the sheet's default), 1 a cell to fill, 2 a filled cell that stays. */
const OPEN = 1;
const LOCKED = 2;
const STYLES = `${XML}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDEDED"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyProtection="1"><protection locked="0"/></xf><xf numFmtId="0" fontId="0" fillId="2" borderId="0" xfId="0" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
// Rows can still be added, removed and sorted; only the headings and the locked cells refuse a change.
const PROTECT =
  '<sheetProtection sheet="1" objects="1" scenarios="1" formatCells="0" formatColumns="0" formatRows="0" insertRows="0" deleteRows="0" sort="0" autoFilter="0"/>';

type Cell = { value: string; style: number };
type Picker = { column: number; values: readonly string[] };

const cell = (value: string, ref: string, style: number): string =>
  value === ''
    ? `<c r="${ref}" s="${style}"/>`
    : cellXml(value, ref).replace('<c ', `<c s="${style}" `);

const rowXml = (cells: readonly Cell[], r: number): string =>
  `<row r="${r}">${cells.map((c, i) => cell(c.value, `${columnName(i)}${r}`, c.style)).join('')}</row>`;

/** The dropdown each column offers: its fixed choices, else the plant's list named for it, if that has entries. */
function pickers(step: SetupTemplateStep, lists: PlantLists): Picker[] {
  return SETUP_TEMPLATES[step].flatMap((column, i) => {
    const source = SETUP_LISTS[step]?.[column.key];
    const values = column.choices ?? (source ? lists[source] : []);
    return values.length > 0 ? [{ column: i, values }] : [];
  });
}

function mainSheet(
  step: SetupTemplateStep,
  machines: readonly MachineRow[],
  picks: Picker[],
  filled: readonly Record<string, string>[],
) {
  const columns = SETUP_TEMPLATES[step];
  const per = SETUP_PER_MACHINE[step];
  const head = columns.map((c) => ({ value: c.required ? `${c.header} *` : c.header, style: 0 }));
  const listed = per
    ? machines.map((machine) =>
        columns.map((c) => {
          const value = c.key === 'machineCode' ? machine.code : '';
          const filled =
            c.key === 'category' && per.filled.includes(c.key) ? machine.category : value;
          return { value: filled, style: per.locked.includes(c.key) ? LOCKED : OPEN };
        }),
      )
    : filled.map((row) => columns.map((c) => ({ value: row[c.key] ?? '', style: OPEN })));
  const rows = [head, ...listed].map((cells, i) => rowXml(cells, i + 1)).join('');
  const cols = `<cols><col min="1" max="${columns.length}" width="22" style="${OPEN}" customWidth="1"/></cols>`;
  const last = ROOM + listed.length + 1;
  const checks = picks
    .map((p, n) => {
      const at = columnName(p.column);
      const from = `'${LISTS}'!$${columnName(n)}$2:$${columnName(n)}$${p.values.length + 1}`;
      return `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="warning" sqref="${at}2:${at}${last}"><formula1>${from}</formula1></dataValidation>`;
    })
    .join('');
  const validations = picks.length
    ? `<dataValidations count="${picks.length}">${checks}</dataValidations>`
    : '';
  return `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${rows}</sheetData>${PROTECT}${validations}</worksheet>`;
}

function plainSheet(rows: readonly (readonly string[])[]): string {
  const data = rows.map((row, r) =>
    rowXml(
      row.map((value) => ({ value, style: 0 })),
      r + 1,
    ),
  );
  return `${XML}<worksheet xmlns="${MAIN}"><sheetData>${data.join('')}</sheetData></worksheet>`;
}

function howToFill(step: SetupTemplateStep, picks: Picker[]): string[][] {
  const columns = SETUP_TEMPLATES[step];
  const per = SETUP_PER_MACHINE[step];
  return [
    ['Column', 'Must be filled', 'What to write', 'Allowed values'],
    ...columns.map((c, i) => [
      c.header,
      c.required ? 'Yes' : 'No',
      c.help,
      c.choices?.join(', ') ??
        (picks.some((p) => p.column === i) ? 'Pick from the list in the cell' : ''),
    ]),
    [],
    ['Keep the headings on the first sheet as they are. One row is one entry.'],
    ...(per
      ? [
          [
            'Each machine has its row already. Grey cells stay as they are; a row you leave empty is skipped.',
          ],
        ]
      : []),
    ...(SETUP_FILLED_STEPS.includes(step)
      ? [
          [
            'The rows are what the plant runs now. Change a cell and load the file back; a row left as it is changes nothing.',
          ],
        ]
      : []),
    ['Loading the same file twice is safe: a row that is already there is left alone.'],
    ['An empty cell never erases what is already saved.'],
  ];
}

/** The template as .xlsx bytes, for one plant. */
export function templateWorkbook(
  step: SetupTemplateStep,
  lists: PlantLists,
  machines: readonly MachineRow[],
  filled: readonly Record<string, string>[] = [],
): Uint8Array<ArrayBuffer> {
  const picks = pickers(step, lists);
  const depth = Math.max(0, ...picks.map((p) => p.values.length));
  const listRows = [
    picks.map((p) => SETUP_TEMPLATES[step][p.column]?.header ?? ''),
    ...Array.from({ length: depth }, (_, r) => picks.map((p) => p.values[r] ?? '')),
  ];
  const sheets = [
    { name: STEP_NAMES[step], xml: mainSheet(step, machines, picks, filled), hidden: false },
    { name: 'How to fill', xml: plainSheet(howToFill(step, picks)), hidden: false },
    { name: LISTS, xml: plainSheet(listRows), hidden: true },
  ];
  const ids = sheets.map((_, i) => i + 1);
  return zip([
    {
      path: '[Content_Types].xml',
      text: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${ids.map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="${TYPE}.worksheet+xml"/>`).join('')}</Types>`,
    },
    {
      path: '_rels/.rels',
      text: `${XML}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      path: 'xl/workbook.xml',
      text: `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name.slice(0, 31))}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    },
    {
      path: 'xl/_rels/workbook.xml.rels',
      text: `${XML}<Relationships xmlns="${PKG}">${ids.map((i) => `<Relationship Id="rId${i}" Type="${REL}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join('')}<Relationship Id="rId${ids.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    },
    { path: 'xl/styles.xml', text: STYLES },
    ...sheets.map((s, i) => ({ path: `xl/worksheets/sheet${i + 1}.xml`, text: s.xml })),
  ]);
}
