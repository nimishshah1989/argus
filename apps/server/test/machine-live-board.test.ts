import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { M_FREE, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * S85 (ADR 0348): one machine can be hidden from the live board on its own, beside the segment and group switches.
 * The switch is one audit line per change, keeps the rest of the machine's metadata, and reaches /config and the list.
 */

let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
  await f.admin.query(`UPDATE machine SET metadata = '{"efficiency": 60}' WHERE id = $1`, [M_FREE]);
}, 180_000);
afterAll(async () => f.stop());

const path = (id: string) => `/api/v1/machines/${id}/live-board`;
const lines = async (id: string) =>
  (
    await f.admin.query(
      `SELECT before, after, l.username FROM audit_log a LEFT JOIN login l ON l.id = a.login_id
        WHERE a.entity = 'machine' AND a.entity_id = $1 AND a.action = 'machine.live_board'
        ORDER BY a.at, a.id`,
      [id],
    )
  ).rows as Array<{ before: unknown; after: unknown; username: string }>;
const metadata = async (id: string) =>
  (await f.admin.query('SELECT metadata FROM machine WHERE id = $1', [id])).rows[0].metadata;
const configRow = async () =>
  (await f.call('GET', '/api/v1/config', f.tokens.head!))
    .json()
    .machines.find((m: { id: string }) => m.id === M_FREE) as Record<string, unknown>;
const listRow = async () =>
  (await f.call('GET', '/api/v1/machines', f.tokens.head!))
    .json()
    .items.find((m: { id: string }) => m.id === M_FREE) as Record<string, unknown>;

describe('hiding one machine from the live board', () => {
  it('saves the switch, writes one audit line per change and none for a repeat', async () => {
    expect((await configRow()).hidden_from_board).toBeUndefined();
    const off = await f.call('PUT', path(M_FREE), f.tokens.head!, {
      hiddenFromBoard: true,
      reason: 'Spare machine',
    });
    expect(off.statusCode).toBe(200);
    expect(off.json()).toEqual({ id: M_FREE, code: 'VC-01', hiddenFromBoard: true });
    expect(await metadata(M_FREE)).toEqual({ efficiency: 60, hiddenFromBoard: true });
    expect((await configRow()).hidden_from_board).toBe(true);
    expect((await listRow()).hiddenFromBoard).toBe(true);

    await f.call('PUT', path(M_FREE), f.tokens.head!, { hiddenFromBoard: true });
    expect(await lines(M_FREE)).toHaveLength(1);

    const back = await f.call('PUT', path(M_FREE), f.tokens.admin!, { hiddenFromBoard: false });
    expect(back.json().hiddenFromBoard).toBe(false);
    expect((await lines(M_FREE)).map((line) => [line.username, line.after])).toEqual([
      ['plant-a-head', { hiddenFromBoard: true, reason: 'Spare machine' }],
      ['plant-a-admin', { hiddenFromBoard: false }],
    ]);
    expect(await metadata(M_FREE)).toEqual({ efficiency: 60 });
    expect((await configRow()).hidden_from_board).toBeUndefined();
  });

  it('refuses people without the Settings right and an unknown field', async () => {
    const operator = await f.call('PUT', path(M_FREE), f.tokens.operator!, {
      hiddenFromBoard: true,
    });
    expect(operator.statusCode).toBe(403);
    const odd = await f.call('PUT', path(M_FREE), f.tokens.head!, { hidden: true });
    expect([400, 422]).toContain(odd.statusCode);
    expect(await lines(M_FREE)).toHaveLength(2);
  });
});
