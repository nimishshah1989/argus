import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { renderPdf } from '../src/modules/reports/pdf.js';
import {
  A,
  M_FREE,
  M_USED,
  startFixture,
  type Fixture,
  type Res,
} from './plant-settings-fixture.js';

/**
 * Machine capacity by size (ADR 0280). Every model, value and sheet is invented. Two machines of one kind share a
 * model typed two ways; the head saves its specs; the capacity page then knows their size, which of them can stand in
 * for the other, and reads a maker's PDF sheet into values to tick, without saving any of them.
 */
let f: Fixture;
let sheet: Buffer;

const SPECS = {
  xTravel: { value: 800, source: null },
  yTravel: { value: 500, source: null },
  tableLoad: { value: 600, source: null },
};
const body = (name: string, specs: object = SPECS) => ({
  name,
  make: 'Acme',
  envelope: 'table',
  aliases: [],
  specs,
});

function uploadSheet(machineId: string): Promise<Res> {
  return f.app.inject({
    method: 'POST',
    url: `/api/v1/machines/${machineId}/files`,
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent('vx sheet.pdf'),
      authorization: `Bearer ${f.tokens.head!}`,
    },
    payload: sheet,
  });
}

beforeAll(async () => {
  f = await startFixture();
  sheet = await renderPdf(
    `<!doctype html><html><body style="font-family: sans-serif">
      <h1>VX series</h1>
      <table style="width: 700px">
        <tr><td style="width: 400px">Item</td><td>VX 500</td><td>VX 800</td></tr>
        <tr><td>X axis travel (mm)</td><td>500</td><td>800</td></tr>
        <tr><td>Y axis travel (mm)</td><td>400</td><td>500</td></tr>
        <tr><td>Table load (kg)</td><td>300</td><td>600</td></tr>
        <tr><td>Spindle speed (rpm)</td><td>10000</td><td>8000</td></tr>
      </table></body></html>`,
  );
  await f.admin.query("UPDATE machine SET model = 'VX 800', category = 'VMC' WHERE id = $1", [
    M_FREE,
  ]);
  await f.admin.query("UPDATE machine SET model = 'vx-800', category = 'VMC' WHERE id = $1", [
    M_USED,
  ]);
  await f.admin.query(
    "INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, severity) VALUES ($1, 'BD-0002', 'stopped', 'open', $2, 'Axis alarm', now(), 'S2')",
    [A, M_USED],
  );
}, 240_000);

afterAll(async () => {
  await f.stop();
});

describe('capacity by size', () => {
  it('is read by the desk and not by the floor; specs are edited by the head and admin only', async () => {
    expect((await f.call('GET', '/api/v1/capacity', f.tokens.supervisor!)).statusCode).toBe(200);
    expect((await f.call('GET', '/api/v1/capacity', f.tokens.operator!)).statusCode).toBe(403);
    expect(
      (await f.call('PUT', '/api/v1/machine-models/VX800', f.tokens.supervisor!, body('VX 800')))
        .statusCode,
    ).toBe(403);
  });

  it('shows machines with no specs as unknown, never as having no backup', async () => {
    const reply = (await f.call('GET', '/api/v1/capacity', f.tokens.head!)).json();
    expect(reply.steps).toEqual([]);
    expect(reply.stopped).toEqual([
      expect.objectContaining({ machineId: M_USED, backupIds: null }),
    ]);
  });

  it('refuses a name that spells another model', async () => {
    const res = await f.call('PUT', '/api/v1/machine-models/VX800', f.tokens.head!, body('VX 500'));
    expect(res.statusCode).toBe(422);
  });

  it('saves specs once for every machine of the model, however its name is typed', async () => {
    const saved = await f.call(
      'PUT',
      '/api/v1/machine-models/VX800',
      f.tokens.head!,
      body('VX 800'),
    );
    expect(saved.statusCode).toBe(200);
    expect(saved.json().specs.xTravel).toMatchObject({ value: 800, source: null });
    const reply = (await f.call('GET', '/api/v1/capacity?months=1', f.tokens.supervisor!)).json();
    expect(reply.months).toBe(1);
    expect(reply.steps).toHaveLength(1);
    expect(reply.steps[0]).toMatchObject({
      category: 'VMC',
      size: { envelope: 'table', x: 800, y: 500, load: 600, height: null },
    });
    expect([...reply.steps[0].machineIds].sort()).toEqual([M_FREE, M_USED].sort());
    expect(reply.stopped[0]).toMatchObject({ machineId: M_USED, backupIds: [M_FREE] });
  });

  it('keeps each plant’s models to itself', async () => {
    const other = await f.call('GET', '/api/v1/machine-models/VX800', f.tokens['b-admin']!);
    expect(other.statusCode).toBe(200);
    expect(other.json().model).toBeNull();
  });

  it('reads a maker’s PDF kept on a machine into values to tick, and saves none of them', async () => {
    const file = await uploadSheet(M_FREE);
    expect(file.statusCode).toBe(200);
    const page = (await f.call('GET', '/api/v1/machine-models/VX800', f.tokens.head!)).json();
    expect(page.sheets).toEqual([expect.objectContaining({ machineId: M_FREE })]);
    const read = await f.call('POST', '/api/v1/machine-models/VX800/read', f.tokens.head!, {
      machineId: M_FREE,
      fileId: file.json().file.id,
    });
    expect(read.statusCode).toBe(200);
    const values = Object.fromEntries(
      (read.json().proposals as Array<{ key: string; value: number }>).map((p) => [p.key, p.value]),
    );
    expect(values).toMatchObject({
      xTravel: 800,
      yTravel: 500,
      tableLoad: 600,
      spindleSpeed: 8000,
    });
    const after = (await f.call('GET', '/api/v1/machine-models/VX800', f.tokens.head!)).json();
    expect(after.model.specs.spindleSpeed).toBeUndefined();
  });

  it('removes a model; its machines go back to specs missing', async () => {
    expect(
      (await f.call('DELETE', '/api/v1/machine-models/VX800', f.tokens.admin!)).json(),
    ).toEqual({
      ok: true,
    });
    const reply = (await f.call('GET', '/api/v1/capacity', f.tokens.head!)).json();
    expect(reply.steps).toEqual([]);
  });
});
