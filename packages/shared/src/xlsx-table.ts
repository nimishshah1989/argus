import { columnName, escapeXml, zip } from './xlsx.js';

/**
 * One sheet laid out as a document for auditors (Bhaven's review PM25): title lines at the top, then a real Excel
 * table (header styling, filter buttons, banded rows) whose header row stays in view while the reader scrolls.
 */
export type TableSheet = {
  /** The tab's name (cut to Excel's 31 characters). */
  name: string;
  /** Lines above the table, in order: the first is printed large and bold (the document's title), the rest bold. */
  title: string[];
  /** The table's column names. Excel needs them unique; a repeat gets " (2)" added. */
  header: string[];
  rows: (string | number)[][];
  /** Column widths in characters; a missing one is sized from its longest value (10 to 40). */
  widths?: number[];
};

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const SHEET_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
// Styles by index (cellXfs): 0 plain, 1 the title, 2 a bold line, 3 the table's header.
const STYLES = `${XML}<styleSheet xmlns="${MAIN}"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

function cell(value: string | number, ref: string, style: number): string {
  const s = style === 0 ? '' : ` s="${style}"`;
  if (typeof value === 'number' && Number.isFinite(value))
    return `<c r="${ref}"${s}><v>${value}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value))}</t></is></c>`;
}

function rowXml(values: readonly (string | number)[], r: number, style: number): string {
  const cells = values
    .map((value, c) => (value === '' ? '' : cell(value, `${columnName(c)}${r}`, style)))
    .join('');
  return `<row r="${r}">${cells}</row>`;
}

/** Column names made unique, as an Excel table requires. */
export function uniqueHeader(header: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return header.map((name) => {
    const plain = name.trim() === '' ? '-' : name;
    const n = (seen.get(plain.toLowerCase()) ?? 0) + 1;
    seen.set(plain.toLowerCase(), n);
    return n === 1 ? plain : `${plain} (${n})`;
  });
}

function widthsOf(sheet: TableSheet, header: string[]): number[] {
  return header.map((name, c) => {
    const given = sheet.widths?.[c];
    if (given !== undefined) return given;
    const longest = Math.max(name.length, ...sheet.rows.map((row) => String(row[c] ?? '').length));
    return Math.min(40, Math.max(10, longest + 2));
  });
}

/** The table's cell range: header row through the last row, at least one body row (Excel refuses an empty table). */
export function tableRef(sheet: Pick<TableSheet, 'title' | 'header' | 'rows'>): string {
  const top = sheet.title.length + (sheet.title.length > 0 ? 2 : 1);
  const bottom = top + Math.max(1, sheet.rows.length);
  return `A${top}:${columnName(Math.max(0, sheet.header.length - 1))}${bottom}`;
}

function worksheetXml(sheet: TableSheet, header: string[]): string {
  const top = sheet.title.length + (sheet.title.length > 0 ? 2 : 1);
  const lines = sheet.title.map((line, i) => rowXml([line], i + 1, i === 0 ? 1 : 2));
  const body = (sheet.rows.length > 0 ? sheet.rows : [[]]).map((row, i) =>
    rowXml(row, top + 1 + i, 0),
  );
  const cols = widthsOf(sheet, header)
    .map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`)
    .join('');
  const pane = `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${top}" topLeftCell="A${top + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`;
  return `${XML}<worksheet xmlns="${MAIN}" xmlns:r="${REL}">${pane}<cols>${cols}</cols><sheetData>${[...lines, rowXml(header, top, 3), ...body].join('')}</sheetData><tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>`;
}

function tableXml(sheet: TableSheet, header: string[]): string {
  const ref = tableRef(sheet);
  const columns = header
    .map((name, i) => `<tableColumn id="${i + 1}" name="${escapeXml(name)}"/>`)
    .join('');
  return `${XML}<table xmlns="${MAIN}" id="1" name="Plan" displayName="Plan" ref="${ref}" headerRowCount="1"><autoFilter ref="${ref}"/><tableColumns count="${header.length}">${columns}</tableColumns><tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`;
}

/**
 * An .xlsx of one sheet laid out as a table for auditors: the title lines, a blank row, then the table with its header
 * frozen. Same stored zip as `workbookBytes`, plus a style sheet and the table part.
 */
export function tableWorkbookBytes(sheet: TableSheet): Uint8Array<ArrayBuffer> {
  const header = uniqueHeader(sheet.header);
  return zip([
    {
      path: '[Content_Types].xml',
      text: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${SHEET_TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${SHEET_TYPE}.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${SHEET_TYPE}.worksheet+xml"/><Override PartName="/xl/tables/table1.xml" ContentType="${SHEET_TYPE}.table+xml"/></Types>`,
    },
    {
      path: '_rels/.rels',
      text: `${XML}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      path: 'xl/workbook.xml',
      text: `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${escapeXml(sheet.name.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      path: 'xl/_rels/workbook.xml.rels',
      text: `${XML}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    },
    { path: 'xl/styles.xml', text: STYLES },
    { path: 'xl/worksheets/sheet1.xml', text: worksheetXml(sheet, header) },
    {
      path: 'xl/worksheets/_rels/sheet1.xml.rels',
      text: `${XML}<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/table" Target="../tables/table1.xml"/></Relationships>`,
    },
    { path: 'xl/tables/table1.xml', text: tableXml(sheet, header) },
  ]);
}
