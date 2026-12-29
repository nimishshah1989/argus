import {
  SETUP_PER_MACHINE,
  SETUP_SAMPLES,
  SETUP_TEMPLATES,
  SETUP_WORKBOOK_STEPS,
  WORKBOOK_COMPANY_QUESTIONS,
  WORKBOOK_COMPANY_TAB,
  WORKBOOK_EXAMPLE_MARK,
  WORKBOOK_GUIDE_TAB,
  WORKBOOK_HELP_MARK,
  WORKBOOK_START_TAB,
  WORKBOOK_STATUS_HEADER,
  SETUP_ASKED_STEPS,
  isSetupOptional,
  workbookKeptQuestion,
  type SetupColumn,
  type SetupTargets,
  type SetupTemplateStep,
} from '@uptimo/shared';
import { cellXml, columnName, escapeXml, zip } from '@uptimo/shared/xlsx';
import { STEP_NAMES } from '../file.js';
import type { MachineRow, PlantLists } from '../template-file.js';

/**
 * The whole-company workbook (ADR 0360). Every list tab is laid out the same way, so a person learns it once:
 * row 1 the headings (orange = must fill), row 2 what to write, row 3 an example, data from row 4, and a last column
 * "Uptimo says" that Uptimo fills in. Dropdowns that name another list point at that list's own tab, so a code typed
 * on Segments is offered on Machines the moment it is typed, before anything is loaded.
 */

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

/** The first row a person types into. */
export const WORKBOOK_FIRST_DATA_ROW = 4;
/** How far down dropdowns reach. */
const LAST_ROW = 3000;

/** Cell looks, by index into cellXfs below. */
const S = {
  plain: 0,
  head: 1,
  must: 2,
  help: 3,
  example: 4,
  status: 5,
  open: 6,
  locked: 7,
  title: 8,
  note: 9,
  good: 10,
  bad: 11,
} as const;

const FILL = (rgb: string) =>
  `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/></patternFill></fill>`;
const STYLES = `${XML}<styleSheet xmlns="${MAIN}"><fonts count="7"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font><font><i/><sz val="11"/><color rgb="FF888888"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF1E7145"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFB3261E"/><name val="Calibri"/></font></fonts><fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${FILL('FFE9EEF6')}${FILL('FFFFE2B8')}${FILL('FFF6F6F6')}${FILL('FFFBFBEF')}${FILL('FFDFEBE1')}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="12"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="0" fontId="3" fillId="5" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="1" fillId="6" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyProtection="1"><protection locked="0"/></xf><xf numFmtId="0" fontId="0" fillId="4" borderId="0" xfId="0" applyFill="1"/><xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

// Rows can be added, deleted and sorted; only the headings, help and example rows refuse a change.
const PROTECT =
  '<sheetProtection sheet="1" objects="1" scenarios="1" formatCells="0" formatColumns="0" formatRows="0" insertRows="0" deleteRows="0" sort="0" autoFilter="0"/>';

type Cell = { value: string | number; style: number };
interface SheetPart {
  name: string;
  xml: string;
}

const cell = (value: string | number, ref: string, style: number): string =>
  value === ''
    ? `<c r="${ref}" s="${style}"/>`
    : cellXml(value, ref).replace('<c ', `<c s="${style}" `);

const rowXml = (cells: readonly Cell[], r: number, height?: number): string =>
  `<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells
    .map((c, i) => cell(c.value, `${columnName(i)}${r}`, c.style))
    .join('')}</row>`;

export const tabName = (step: SetupTemplateStep): string => STEP_NAMES[step].slice(0, 31);
const quoted = (tab: string): string => `'${tab.replace(/'/g, "''")}'`;

/** Where a column's dropdown comes from: another tab's code column, or a fixed list. */
const FROM_TAB: Record<string, { step: SetupTemplateStep; key: string }> = {
  segmentCode: { step: 'segments', key: 'code' },
  groupCode: { step: 'groups', key: 'code' },
  defaultShift: { step: 'shifts', key: 'code' },
  machineCode: { step: 'machines', key: 'code' },
};

function validation(
  step: SetupTemplateStep,
  column: SetupColumn,
  index: number,
  lists: PlantLists,
) {
  const at = columnName(index);
  const range = `${at}${WORKBOOK_FIRST_DATA_ROW}:${at}${LAST_ROW}`;
  const open = (formula: string) =>
    `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorStyle="warning" sqref="${range}"><formula1>${formula}</formula1></dataValidation>`;
  const source = FROM_TAB[column.key];
  if (source && source.step !== step) {
    const target = SETUP_TEMPLATES[source.step].findIndex((c) => c.key === source.key);
    if (target >= 0) {
      const col = columnName(target);
      return open(
        escapeXml(
          `${quoted(tabName(source.step))}!$${col}$${WORKBOOK_FIRST_DATA_ROW}:$${col}$${LAST_ROW}`,
        ),
      );
    }
  }
  const fixed =
    column.choices ?? (column.key === 'pmType' && lists.pmTypes.length > 0 ? lists.pmTypes : null);
  const inline = fixed?.join(',');
  // A list written into the rule itself is capped at 255 characters by Excel.
  if (inline && inline.length < 250 && !inline.includes('"')) return open(escapeXml(`"${inline}"`));
  return '';
}

/** A row of a loaded or checked file, written back with Uptimo's word on it in the last column. */
export interface NotedRow {
  row: number;
  /** The cells as they were read, by column heading. */
  cells: Record<string, string>;
  status: string;
  ok: boolean;
}

function notedRows(step: SetupTemplateStep, noted: readonly NotedRow[]): string[] {
  const columns = SETUP_TEMPLATES[step];
  return noted.map((line) =>
    rowXml(
      [
        ...columns.map((c) => ({ value: line.cells[c.header] ?? '', style: S.open })),
        { value: line.status, style: line.ok ? S.good : S.bad },
      ],
      line.row,
    ),
  );
}

function listTab(
  step: SetupTemplateStep,
  lists: PlantLists,
  machines: readonly MachineRow[],
  noted?: readonly NotedRow[],
): SheetPart {
  const columns = SETUP_TEMPLATES[step];
  const head = [
    ...columns.map((c) => ({
      value: c.required ? `${c.header} *` : c.header,
      style: c.required ? S.must : S.head,
    })),
    { value: WORKBOOK_STATUS_HEADER, style: S.status },
  ];
  const help = [
    ...columns.map((c) => ({ value: c.help, style: S.help })),
    { value: WORKBOOK_HELP_MARK, style: S.help },
  ];
  const sample = SETUP_SAMPLES[step][0] ?? {};
  const example = [
    ...columns.map((c) => ({ value: sample[c.key] ?? '', style: S.example })),
    { value: WORKBOOK_EXAMPLE_MARK, style: S.example },
  ];
  const per = SETUP_PER_MACHINE[step];
  const listed = per
    ? machines.map((machine) => [
        ...columns.map((c) => {
          const value =
            c.key === 'machineCode'
              ? machine.code
              : c.key === 'category' && per.filled.includes(c.key)
                ? machine.category
                : '';
          return { value, style: per.locked.includes(c.key) ? S.locked : S.open };
        }),
        { value: '', style: S.locked },
      ])
    : [];
  const rows = [
    rowXml(head, 1),
    rowXml(help, 2, 48),
    rowXml(example, 3),
    ...(noted
      ? notedRows(step, noted)
      : listed.map((cells, i) => rowXml(cells, WORKBOOK_FIRST_DATA_ROW + i))),
  ].join('');
  const cols = `<cols><col min="1" max="${columns.length}" width="22" style="${S.open}" customWidth="1"/><col min="${columns.length + 1}" max="${columns.length + 1}" width="48" style="${S.locked}" customWidth="1"/></cols>`;
  const checks = columns.map((c, i) => validation(step, c, i, lists)).filter(Boolean);
  const validations = checks.length
    ? `<dataValidations count="${checks.length}">${checks.join('')}</dataValidations>`
    : '';
  const view = `<sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A${WORKBOOK_FIRST_DATA_ROW}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`;
  return {
    name: tabName(step),
    xml: `${XML}<worksheet xmlns="${MAIN}">${view}${cols}<sheetData>${rows}</sheetData>${PROTECT}${validations}</worksheet>`,
  };
}

function textSheet(name: string, rows: readonly Cell[][], widths: readonly number[]): SheetPart {
  const cols = `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`;
  const data = rows.map((cells, r) => rowXml(cells, r + 1)).join('');
  return {
    name,
    xml: `${XML}<worksheet xmlns="${MAIN}">${cols}<sheetData>${data}</sheetData></worksheet>`,
  };
}

const t = (value: string, style: number = S.plain): Cell => ({ value, style });

function startTab(company: string, problems: readonly string[] = []): SheetPart {
  const order = SETUP_WORKBOOK_STEPS.map((step, i) => [
    t(String(i + 1)),
    t(tabName(step)),
    t(isSetupOptional(step) ? 'Optional' : 'Must have'),
    t(
      SETUP_TEMPLATES[step]
        .filter((c) => c.required)
        .map((c) => c.header)
        .join(', '),
      S.note,
    ),
  ]);
  const rows: Cell[][] = [
    [t(`Uptimo setup for ${company}`, S.title)],
    ...problems.map((problem) => [t(`⚠ ${problem}`, S.bad)]),
    [],
    [t('How this works', S.head)],
    [t('1. Fill the "Your company" tab first: how many machines and people you have.')],
    [t('2. Then fill the tabs in the order below. Each tab is one list; one row is one entry.')],
    [t('3. Orange headings must be filled. A cell with a small arrow lets you pick from a list.')],
    [
      t(
        '4. Row 2 of each tab says what to write in each column. Row 3 is an example. Uptimo skips both.',
      ),
    ],
    [t('5. You can stop and continue any day. Add 25 machines today and 30 more tomorrow.')],
    [
      t(
        '6. Load the file in Uptimo (Settings > Company setup > Load the whole workbook) as often as you like.',
      ),
    ],
    [t('   Rows already loaded are left alone; only new or changed rows are saved.')],
    [t('7. The "Uptimo says" column tells you, row by row, what was loaded and what needs a fix.')],
    [
      t(
        'Deleting a row here never deletes anything in Uptimo. To stop using a machine, set its Status to scrapped.',
      ),
    ],
    [t('The full meaning of every column is on the "Column guide" tab.')],
    [],
    [t('Order', S.head), t('Tab', S.head), t('Needed?', S.head), t('Must-fill columns', S.head)],
    ...order,
  ];
  return textSheet(WORKBOOK_START_TAB, rows, [8, 22, 14, 70]);
}

function companyTab(company: string, targets: SetupTargets | null): SheetPart {
  const optional = SETUP_WORKBOOK_STEPS.filter((step) => SETUP_ASKED_STEPS.includes(step));
  const answer = (value: string | number): Cell => ({ value, style: S.open });
  const rows: Cell[][] = [
    [t('Question', S.head), t('Your answer', S.must)],
    [t('Company'), t(company, S.locked)],
    [t(WORKBOOK_COMPANY_QUESTIONS.machines), answer(targets?.machines ?? '')],
    [t(WORKBOOK_COMPANY_QUESTIONS.people), answer(targets?.people ?? '')],
    ...optional.map((step) => [
      t(workbookKeptQuestion(tabName(step))),
      answer(targets ? (targets.notKept.includes(step) ? 'No' : 'Yes') : ''),
    ]),
    [],
    [t('These numbers are what "Machines 55 of 120" counts against. Change them here any time.')],
    [t('Answer No for a list you do not keep, and it stops counting as missing.')],
  ];
  const keptRange = `B5:B${4 + optional.length}`;
  const yesNo = optional.length
    ? `<dataValidations count="1"><dataValidation type="list" allowBlank="1" sqref="${keptRange}"><formula1>"Yes,No"</formula1></dataValidation></dataValidations>`
    : '';
  const base = textSheet(WORKBOOK_COMPANY_TAB, rows, [64, 30]);
  return { ...base, xml: base.xml.replace('</worksheet>', `${PROTECT}${yesNo}</worksheet>`) };
}

function guideTab(): SheetPart {
  const rows: Cell[][] = [
    [
      t('Tab', S.head),
      t('Column', S.head),
      t('Must fill', S.head),
      t('What to write', S.head),
      t('Allowed values', S.head),
    ],
    ...SETUP_WORKBOOK_STEPS.flatMap((step) =>
      SETUP_TEMPLATES[step].map((c) => [
        t(tabName(step)),
        t(c.header),
        t(c.required ? 'Yes' : 'No'),
        t(c.help, S.note),
        t(
          c.choices?.join(', ') ??
            (FROM_TAB[c.key] ? `A code from the ${tabName(FROM_TAB[c.key]!.step)} tab` : ''),
        ),
      ]),
    ),
  ];
  return textSheet(WORKBOOK_GUIDE_TAB, rows, [16, 24, 10, 70, 36]);
}

/** The whole-company workbook as .xlsx bytes. */
export function setupWorkbook(input: {
  company: string;
  targets: SetupTargets | null;
  lists: PlantLists;
  machines: readonly MachineRow[];
  /** A returned copy of the person's file: each list's rows as read, with what happened to them. */
  noted?: Partial<Record<SetupTemplateStep, readonly NotedRow[]>>;
  /** Tabs that could not be read at all, in words, shown at the top of "Start here". */
  problems?: readonly string[];
}): Uint8Array<ArrayBuffer> {
  const sheets = [
    startTab(input.company, input.problems),
    companyTab(input.company, input.targets),
    ...SETUP_WORKBOOK_STEPS.map((step) =>
      listTab(step, input.lists, input.machines, input.noted?.[step]),
    ),
    guideTab(),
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
      text: `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    },
    {
      path: 'xl/_rels/workbook.xml.rels',
      text: `${XML}<Relationships xmlns="${PKG}">${ids.map((i) => `<Relationship Id="rId${i}" Type="${REL}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join('')}<Relationship Id="rId${ids.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    },
    { path: 'xl/styles.xml', text: STYLES },
    ...sheets.map((s, i) => ({ path: `xl/worksheets/sheet${i + 1}.xml`, text: s.xml })),
  ]);
}
