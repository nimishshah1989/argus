import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { A, SEG_A, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Bhaven's review row 36: Add machine on the Machines register takes every field of the old machine form. The
 * nameplate columns come back in the reply; length, width, conveyor and efficiency go into `metadata`, which an
 * edit never rewrites (it also holds the production switch).
 */

let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
});
afterAll(async () => {
  await f?.stop();
});

const FULL = {
  code: 'VC-90',
  segmentId: SEG_A,
  category: 'Vertical Machining Center',
  make: 'Make Co',
  model: 'V-500',
  serial: 'SN-1',
  controller: 'Fanuc 0i-MF',
  controllerModel: 'A02B',
  controllerSerial: 'E-77',
  year: '2025',
  purchasedOn: '2025-03-01',
  powerKw: '22',
  capacityKva: '',
  location: 'Plant 1',
  cell: '7',
  assetCode: 'AS-9',
  lengthMm: '4500',
  widthMm: '2500',
  conveyor: 'R',
  efficiency: '85',
};

const metadataOf = async (id: string) =>
  (await f.admin.query('SELECT metadata FROM machine WHERE tenant_id = $1 AND id = $2', [A, id]))
    .rows[0].metadata as Record<string, unknown>;

describe('Add machine with every register field', () => {
  it('stores the nameplate columns and the metadata the export reads', async () => {
    const res = await f.call('POST', '/api/v1/machines', f.tokens.head!, FULL);
    expect(res.statusCode, res.body).toBe(201);
    const made = res.json();
    expect(made).toMatchObject({
      code: 'VC-90',
      controller: 'Fanuc 0i-MF',
      controllerModel: 'A02B',
      controllerSerial: 'E-77',
      year: 2025,
      purchasedOn: '2025-03-01',
      powerKw: 22,
      capacityKva: null,
      assetCode: 'AS-9',
      criticality: 'B',
    });
    expect(await metadataOf(made.id)).toEqual({
      length: 4500,
      width: 2500,
      conveyor: 'R',
      efficiency: 85,
    });

    const edited = await f.call('PUT', `/api/v1/machines/${made.id}`, f.tokens.head!, {
      controller: 'Siemens 828D',
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(edited.json()).toMatchObject({ controller: 'Siemens 828D', powerKw: 22 });
    expect(await metadataOf(made.id)).toEqual({
      length: 4500,
      width: 2500,
      conveyor: 'R',
      efficiency: 85,
    });
  });

  it('refuses a date that does not exist and a negative power', async () => {
    const day = await f.call('POST', '/api/v1/machines', f.tokens.head!, {
      code: 'VC-91',
      purchasedOn: '2025-02-30',
    });
    expect(day.statusCode).toBe(422);
    const power = await f.call('POST', '/api/v1/machines', f.tokens.head!, {
      code: 'VC-92',
      powerKw: '-1',
    });
    expect(power.statusCode).toBe(422);
  });

  it('is refused to a supervisor (head and admin keep the machine list)', async () => {
    const res = await f.call('POST', '/api/v1/machines', f.tokens.supervisor!, { code: 'VC-93' });
    expect(res.statusCode).toBe(403);
  });
});
