import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { modelLookupReplySchema, plateReadingReplySchema } from '@uptimo/shared/machine-plate';
import { modelSubjectId } from '../src/modules/ai/machine-photos/features.js';
import { A, M_FREE, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * The reading routes of ADR 0380 (S91), with made-up data. Tests run with no AI key, so asking for a reading is refused
 * in words (an invented value must never reach the screen); a stored answer is read back as it is.
 */
let f: Fixture;
const PHOTO = '10000000-0000-4000-8000-0000000003a1';
const plate = (id: string, file: string) => `/api/v1/machines/${id}/plate-reading/${file}`;
const lookup = (id: string) => `/api/v1/machines/${id}/model-lookup`;

async function stored(feature: string, type: string, id: string, output: object) {
  await f.admin.query(
    `INSERT INTO ai_suggestion (tenant_id, feature, subject_type, subject_id, prompt_version, model_ref, status,
                                outcome, output)
     VALUES ($1, $2, $3, $4, 'v1', 'test-model', 'ready', 'ok', $5)`,
    [A, feature, type, id, JSON.stringify(output)],
  );
}

beforeAll(async () => {
  f = await startFixture();
  await f.admin.query(
    `INSERT INTO file (id, tenant_id, kind, s3_key, mime, bytes, sha256, content, machine_id)
     VALUES ($1, $2, 'photo', 'db:machine/plate', 'image/jpeg', 4, $3, $4, $5)`,
    [PHOTO, A, '0'.repeat(64), Buffer.from([0xff, 0xd8, 0xff, 0xd9]), M_FREE],
  );
  await f.admin.query(`UPDATE machine SET make = 'ACME', model = 'TL-500' WHERE id = $1`, [M_FREE]);
}, 120_000);
afterAll(async () => f.stop());

describe('machine photo readings (ADR 0380)', () => {
  it('says plainly that reading and the lookup are off on a server without keys', async () => {
    const res = await f.call('GET', '/api/v1/machine-photos/reading', f.tokens.head!);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.plate).toMatchObject({
      available: false,
      reason: expect.stringContaining('no AI key'),
    });
    expect(body.lookup.available).toBe(false);
  });

  it('refuses to read without a key, and keeps the lists to the people who set machines up', async () => {
    const ask = await f.call('POST', `/api/v1/machines/${M_FREE}/plate-reading`, f.tokens.head!, {
      fileId: PHOTO,
    });
    expect(ask.statusCode).toBe(409);
    expect((await f.call('POST', lookup(M_FREE), f.tokens.head!)).statusCode).toBe(409);
    for (const role of ['operator', 'technician'])
      expect((await f.call('GET', plate(M_FREE, PHOTO), f.tokens[role]!)).statusCode).toBe(403);
  });

  it('reads back a stored plate reading, and hides it from another company', async () => {
    const values = [{ key: 'make', value: 'ACME', ticked: true, doubt: null }];
    await stored('machine_plate', 'machine_photo', PHOTO, { values });
    const res = await f.call('GET', plate(M_FREE, PHOTO), f.tokens.head!);
    expect(res.statusCode).toBe(200);
    expect(plateReadingReplySchema.parse(res.json())).toEqual({
      status: 'ready',
      problem: null,
      values,
    });
    expect((await f.call('GET', plate(M_FREE, PHOTO), f.tokens['b-admin']!)).statusCode).toBe(404);
  });

  it('shows a model never looked up as none, and a stored lookup for every machine of that model', async () => {
    expect((await f.call('GET', lookup(M_FREE), f.tokens.head!)).json().status).toBe('none');
    const found = [
      {
        key: 'swingDiameter',
        value: 600,
        url: 'https://acme-machine.example/tl500',
        title: null,
        quote: 'Swing 600 mm',
        sourceKind: 'maker',
      },
    ];
    await stored('model_lookup', 'machine_model_key', modelSubjectId('TL500'), {
      searched: 'ACME TL-500',
      found,
    });
    const reply = modelLookupReplySchema.parse(
      (await f.call('GET', lookup(M_FREE), f.tokens.head!)).json(),
    );
    expect(reply).toEqual({ status: 'ready', problem: null, searched: 'ACME TL-500', found });
  });
});
