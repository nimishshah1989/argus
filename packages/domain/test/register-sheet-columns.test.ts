import { describe, expect, it } from 'vitest';
import { workbookSheets, type ExportRow } from '../src/index.js';
import { EXPORT_DATA } from './answer-key/workbook-export.js';

/**
 * Bhaven's review row 34: every value sits under its own column, as in the old platform's export (CNC Machine Master
 * puts the controller columns between Serial No and Year). Read by header name, never by position.
 */

const SHEETS: ReadonlyArray<[string, string]> = [
  ['CNC Machine Master', 'CNC'],
  ['Conventional Machines', 'Conventional'],
  ['Process Machines', 'Process'],
  ['DG Sets', 'DG'],
  ['Utilities', 'Utility'],
];

const blank = (value: unknown): string | number =>
  value === null || value === undefined ? '' : (value as string | number);

function byHeader(name: string): Record<string, unknown>[] {
  const sheet = workbookSheets(EXPORT_DATA).find((s) => s.name === name);
  if (!sheet) throw new Error(`no sheet ${name}`);
  const at = sheet.rows.findIndex((row) => row[0] === 'Sr.');
  const header = sheet.rows[at] as string[];
  return sheet.rows
    .slice(at + 1)
    .map((row: ExportRow) => Object.fromEntries(header.map((h, i) => [h, row[i]])));
}

describe('register sheets put each value under its own column', () => {
  for (const [name, segment] of SHEETS) {
    it(name, () => {
      const machines = EXPORT_DATA.data.machines.filter((m) => m.segment === segment);
      const rows = byHeader(name);
      expect(rows).toHaveLength(machines.length);
      rows.forEach((row, i) => {
        const m = machines[i]!;
        const id = segment === 'DG' ? 'DG ID' : 'Machine ID';
        expect(row[id]).toBe(m.id);
        expect(row['Make'], m.id).toBe(blank(m.make));
        expect(row['Model'], m.id).toBe(blank(m.model));
        expect(row['Serial No'], m.id).toBe(blank(m.serial));
        expect(row['Year'], m.id).toBe(blank(m.year));
        expect(row['Date of Purchase'], m.id).toBe(blank(m.purchasedOn));
        expect(row['Location'], m.id).toBe(blank(m.location));
        expect(row['Cell'], m.id).toBe(blank(m.cell));
        if (segment === 'DG') expect(row['Capacity(KVA)'], m.id).toBe(blank(m.capacityKva));
        else expect(row['Power(KVA)'], m.id).toBe(blank(m.powerKw));
        if (segment === 'CNC') {
          expect(row['Controller'], m.id).toBe(blank(m.controller));
          expect(row['Ctrl Model'], m.id).toBe(blank(m.controllerModel));
          expect(row['Ctrl Sr No'], m.id).toBe(blank(m.controllerSerial));
          expect(row['Asset Code'], m.id).toBe(blank(m.assetCode));
        }
      });
    });
  }
});
