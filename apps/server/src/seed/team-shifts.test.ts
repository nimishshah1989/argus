import { describe, expect, it } from 'vitest';
import { readTeamShifts, teamShiftsLines } from './team-shifts.js';

// Bhaven's review row 66: the export's Settings tab carries each team member's usual shift.
const grids = {
  Settings: [
    ['Parameter', 'Value'],
    ['Production Hrs/Day', 22],
    [],
    ['Team Members', 'Type', 'Status', 'Usual shift'],
    ['Person A', 'Team', 'Active', '2'],
    ['Person  B ', 'Team', 'Active', 1],
    ['Vendor C', 'Vendor', 'Active', null],
    [null, null, null, null],
    ['Maintenance Codes', 'Description'],
    ['E', 'Electrical'],
  ],
};

describe('the usual shifts of the export', () => {
  it('reads the team table to its first blank row, a vendor with no shift as none', () => {
    expect(readTeamShifts(grids)).toEqual([
      { name: 'Person A', shift: '2' },
      { name: 'Person B', shift: '1' },
      { name: 'Vendor C', shift: null },
    ]);
  });

  it('is null when the export has no Settings team table', () => {
    expect(readTeamShifts({})).toBeNull();
    expect(readTeamShifts({ Settings: [['Parameter', 'Value']] })).toBeNull();
  });

  it('prints counts only, never a name', () => {
    const lines = teamShiftsLines({
      applied: false,
      rows: 3,
      set: 2,
      unchanged: 0,
      noShift: 1,
      unknown: 0,
      twice: 0,
    });
    expect(lines.join('\n')).not.toMatch(/Person|Vendor C/);
    expect(lines.at(-1)).toMatch(/DRY RUN/);
  });
});
