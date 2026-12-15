// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { parseRegister, registerAddress } from './register-scope.js';

vi.mock('../figures/live.js', () => ({
  catalogue: (key: string) => key,
  liveCodes: async () => (id: string) => ({ a: 'TC-1', b: 'LATHE-1', c: 'LATHE-2' })[id] ?? null,
  liveDrill: async (_client: unknown, type: string, ids: readonly string[]) => ({
    type,
    rows: ids.map((id) => ({
      id,
      code: { a: 'TC-1', b: 'LATHE-1', c: 'LATHE-2' }[id],
      cell: '1',
      category: null,
      make: null,
      model: null,
      year: null,
      status: 'active',
      segment: null,
    })),
  }),
  liveReply: async () => ({
    asOf: '2026-11-11',
    figures: [
      {
        key: 'registers',
        screen: 'registers',
        owner: 39,
        status: 'ready',
        value: {
          pages: [
            {
              page: 'machines',
              title: 'CNC Machines',
              kpis: [],
              tables: [{ title: '', header: ['#', 'Machine ID'], rows: [['1', 'TC-1']] }],
            },
            {
              page: 'conv',
              title: 'Conventional Machines',
              kpis: [],
              tables: [
                {
                  title: '',
                  header: ['#', 'Machine ID', 'Category'],
                  rows: [
                    ['1', 'LATHE-1', 'Lathe'],
                    ['2', 'LATHE-2 NOT IN PRODUCTION DATA', 'Lathe'],
                  ],
                },
              ],
            },
          ],
        },
        drill: { type: 'machine', ids: ['a', 'b', 'c'] },
      },
    ],
  }),
}));

const { liveRows } = await import('./live.js');

describe('"See the machines" on one register opens only that register’s machines (15 Dec 2026)', () => {
  it('names a register page in the drawer address, and reads only that address back', () => {
    expect(registerAddress('conv')).toBe('registers:register:conv');
    expect(parseRegister('registers:register:conv')).toBe('conv');
    expect(parseRegister('registers')).toBeNull();
    expect(parseRegister('registers:register:')).toBeNull();
    expect(parseRegister('a5-energy:cell:1')).toBeNull();
  });

  it('keeps only the machines the page lists, named after the page with its own count', async () => {
    const model = await liveRows('registers:register:conv', {});
    expect(model?.figure).toBe('registers:register:conv');
    expect(model?.label).toBe('Conventional Machines');
    expect(model?.value).toBe('2');
    expect(model?.rows.map((row) => row.key).sort()).toEqual(['LATHE-1', 'LATHE-2']);
  });

  it('opens nothing for a register the figure does not have', async () => {
    expect(await liveRows('registers:register:dg', {})).toBeNull();
  });
});
