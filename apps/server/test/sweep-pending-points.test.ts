import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { workbookBytes } from '@uptimo/shared/xlsx';
import { A, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

/**
 * Pending points of the 22 Dec bug sweep, through the real routes: the people `/config` marks as sign-in seats (the
 * pickers leave them out), and a stock file that never changes a known spare's unit.
 */
let f: Fixture;
let keys = 0;

beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => {
  await f.stop();
});

const sup = () => f.tokens.supervisor!;
const post = (url: string, token: string, payload: object = {}): Promise<Res> =>
  f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/json',
      'idempotency-key': `sweep-${(keys += 1)}`,
      authorization: `Bearer ${token}`,
    },
    payload,
  });

describe('/config people', () => {
  it('marks a person whose only sign-in is the admin or the live board as a seat, and nobody else', async () => {
    const board = await f.admin.query(
      "INSERT INTO person (tenant_id, name, team) VALUES ($1, 'Shop Floor Board', 'production') RETURNING id",
      [A],
    );
    await f.admin.query(
      `INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared)
       SELECT $1, $2, 'plant-a-board-seat', password_hash, 'board', false FROM login WHERE username = 'plant-a-admin'`,
      [A, board.rows[0].id],
    );
    const unsigned = await f.admin.query(
      "INSERT INTO person (tenant_id, name, team) VALUES ($1, 'No Login Fitter', 'maintenance') RETURNING id",
      [A],
    );
    const people = (await f.call('GET', '/api/v1/config', sup())).json().people as {
      id: string;
      name: string;
      systemOnly?: boolean;
    }[];
    const seat = (name: string) => people.find((person) => person.name === name)?.systemOnly;
    expect(seat('plant-a admin')).toBe(true);
    expect(seat('Shop Floor Board')).toBe(true);
    expect(seat('plant-a supervisor')).toBe(false);
    expect(seat('plant-a technician')).toBe(false);
    // A person with no sign-in at all (an on-roll fitter) is still someone the pickers offer.
    expect(people.find((person) => person.id === unsigned.rows[0].id)?.systemOnly).toBe(false);
  });
});

describe('the stock file and units', () => {
  const upload = (rows: (string | number)[][]): Promise<Res> =>
    f.app.inject({
      method: 'POST',
      url: '/api/v1/spares/stock/upload',
      headers: {
        host: 'plant-a.localhost',
        'content-type': 'application/octet-stream',
        'x-file-name': encodeURIComponent('stock.xlsx'),
        authorization: `Bearer ${sup()}`,
      },
      payload: Buffer.from(
        workbookBytes([{ name: 'Sheet1', rows: [['Item', 'Description', 'UoM', 'Qty'], ...rows] }]),
      ),
    });
  const MAPPING = { code: 'Item', name: 'Description', stock: 'Qty', unit: 'UoM' };
  const unitOf = async (code: string) =>
    ((await f.call('GET', `/api/v1/spares?q=${code}`, sup())).json().spares[0] as { unit: string })
      .unit;

  it("names a new spare's unit from the file, and never changes a known spare's unit", async () => {
    const first = await upload([['HYD-OIL', 'Hydraulic oil 68', 'litre', 40]]);
    const loaded = await post(`/api/v1/spares/stock/batches/${first.json().batchId}/load`, sup(), {
      mapping: MAPPING,
      asOf: '2026-12-20T10:00:00.000Z',
    });
    expect(loaded.statusCode).toBe(200);
    expect(await unitOf('HYD-OIL')).toBe('litre');

    // SAP's own unit for the same spare, same stock: nothing to change, and the plant's "litre" stays.
    const second = await upload([['HYD-OIL', 'Hydraulic oil 68', 'L', 40]]);
    const batch = second.json().batchId as string;
    const check = await post(`/api/v1/spares/stock/batches/${batch}/check`, sup(), {
      mapping: MAPPING,
      asOf: '2026-12-21T10:00:00.000Z',
    });
    expect(check.json().counts).toEqual({ new: 0, changed: 0, same: 1, error: 0 });
    const again = await post(`/api/v1/spares/stock/batches/${batch}/load`, sup(), {
      mapping: MAPPING,
      asOf: '2026-12-21T10:00:00.000Z',
    });
    expect(again.statusCode).toBe(200);
    expect(await unitOf('HYD-OIL')).toBe('litre');
  });
});
