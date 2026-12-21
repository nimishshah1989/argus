import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '@uptimo/shared';
import { workbookSheets, type EngineData } from '@uptimo/domain';
import { exportDataFor } from './export-data.js';

// Bhaven's review row 66 (21 Dec): the old Settings team list holds the maintenance staff and vendors, each with a
// usual shift. Cosmos's export listed all 110 people, operators included, every shift blank.
const person = (code: string, team: string, defaultShift: string | null) => ({
  id: code,
  code,
  displayName: code,
  team,
  active: true,
  defaultShift,
});

const data = {
  timeZone: 'Asia/Kolkata',
  machines: [],
  moves: [],
  tickets: [],
  tasks: [],
  reports: [],
  people: [
    person('P-tech', 'maintenance', '2'),
    person('P-oper', 'production', '1'),
    person('P-vend', 'vendor', null),
  ],
  lists: {},
} as unknown as EngineData;

describe('the Settings team list of the workbook', () => {
  it('lists the maintenance staff and vendors with their usual shift, and no operator', () => {
    const input = { data, profile: DEFAULT_PROFILE, tenant: 'Plant', asOf: '2026-12-21' };
    const exported = exportDataFor(input);
    expect(exported.settings.team.map((member) => member.name)).toEqual(['P-tech', 'P-vend']);
    const rows = workbookSheets(exported).find((sheet) => sheet.name === 'Settings')!.rows;
    const at = rows.findIndex((row) => row[0] === 'Team Members');
    expect(rows.slice(at + 1, at + 3)).toEqual([
      ['P-tech', 'Team', 'Active', '2'],
      ['P-vend', 'Vendor', 'Active', ''],
    ]);
  });
});
