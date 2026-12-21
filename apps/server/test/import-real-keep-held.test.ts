import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ImportFatalError } from '../src/modules/imports/batch.js';
import { importRealExport } from '../src/modules/imports/real-import.js';
import { parseCliArgs } from '../src/modules/imports/security.js';
import { undoImport } from '../src/modules/imports/undo.js';
import { seedCosmos } from '../src/seed/cosmos.js';
import { runCutover } from '../src/seed/cutover-load.js';
import type { Grids } from '../src/seed/cutover-sheets.js';
import { startTestDb, type TestDb } from './harness.js';

const doc = (name: string) =>
  fileURLToPath(new URL(`../../../fixtures/cosmos-seed/${name}`, import.meta.url));
type Ticket = Record<string, unknown> & { ref: string; machine: string };
const fixture = (): Ticket[] =>
  (
    JSON.parse(
      readFileSync(new URL('./fixtures/bhavin-export.pseudonymised.json', import.meta.url), 'utf8'),
    ) as { tickets: Ticket[] }
  ).tickets;

/**
 * A later pull of his export onto a plant that already holds some of its tickets: an earlier pull loaded the first
 * 200, one of those has changed since, and one more is held as a workbook summary under the same BD number.
 */
let db: TestDb;
let tenantId: string;
let tenant: { id: string; timeZone: string };
const all = fixture();
const early = all.slice(0, 200);
const late = all.slice(200);
const summary = late.find(
  (t) => t.kind === 'stopped' && t.status === 'closed' && t.report,
) as Ticket;
const changed = (): Ticket[] => {
  const tickets = fixture();
  (tickets[0] as Ticket).problem = `${String((tickets[0] as Ticket).problem)} (edited)`;
  // Its machine is one the plant does not have: a kept ticket is never read, so this must not stop the pull.
  (tickets[0] as Ticket).machine = 'ZZ-99';
  return tickets;
};

/** A one-row Breakdown Log naming `summary`'s machine and BD number: what `cutover:import` loads as a summary. */
const workbook = (): Grids => ({
  'Breakdown Log': [
    'Sr.|Machine ID|Date|Shift|Problem Description|Observed By|Corrective Action|Done By|Supported By|Machine downtime (Min)|Maint Code|E/M|Record ID|Response time (Min)|Repair time (Min)|Ticket ID|Ticket No.|Source|Follow-up (Min)'.split(
      '|',
    ),
    `1|${summary.machine}|05-11-2026|1|Alarm on screen|Operator|Reset|Tarak P||40|E|E|bd_live_keep1|6|34|t_keep1|${summary.ref}|Phone|`.split(
      '|',
    ),
  ],
});

const count = async (sql: string): Promise<number> =>
  Number((await db.admin.query(sql, [tenantId])).rows[0].n);

beforeAll(async () => {
  db = await startTestDb();
  await seedCosmos(db.admin, {
    exportPath: doc('source/cosmos-platform-export-2026-10-28.json'),
    livePath: doc('bhavin-v3/live-config-2026-11-09.json'),
    glossaryPath: doc('bhavin-v3/glossary-2026-11-09.json'),
  });
  const row = (await db.admin.query("SELECT id, time_zone FROM tenant WHERE slug = 'cosmos'"))
    .rows[0] as { id: string; time_zone: string };
  tenantId = row.id;
  tenant = { id: row.id, timeZone: row.time_zone };
  await importRealExport(db.app, tenantId, { tickets: early });
}, 240_000);

afterAll(async () => {
  await db.stop();
});

describe('a later pull of his export with --keep-held', () => {
  let phoneBatch: string;

  it('the strict mode still stops the whole file on a changed ticket', async () => {
    await expect(importRealExport(db.app, tenantId, { tickets: changed() })).rejects.toBeInstanceOf(
      ImportFatalError,
    );
    expect(await count('SELECT count(*) AS n FROM ticket WHERE tenant_id = $1')).toBe(200);
  });

  it('loads the new tickets in full and lists the held ones without touching them', async () => {
    const loaded = await runCutover(db.app, tenant, workbook(), { apply: true });
    expect(loaded.phone).toMatchObject({ status: 'done', imported: 1 });
    phoneBatch = loaded.phone?.batchId as string;
    const before = (
      await db.admin.query('SELECT problem, last_event_seq FROM ticket WHERE ref = $1', [
        all[0]?.ref,
      ])
    ).rows[0];

    const { stats } = await importRealExport(
      db.app,
      tenantId,
      { tickets: changed() },
      { keepHeld: true },
    );
    expect(stats).toMatchObject({
      status: 'done',
      imported: late.length - 1,
      skipped: 199,
      changedSinceLoad: [all[0]?.ref],
      heldElsewhere: [summary.ref],
    });
    expect(await count('SELECT count(*) AS n FROM ticket WHERE tenant_id = $1')).toBe(all.length);
    const after = (
      await db.admin.query('SELECT problem, last_event_seq FROM ticket WHERE ref = $1', [
        all[0]?.ref,
      ])
    ).rows[0];
    expect(after).toEqual(before);
    // The workbook summary is still a summary: a stop and a close, nothing else.
    expect(
      await count(
        `SELECT count(*) AS n FROM ticket_event e JOIN ticket t ON t.id = e.ticket_id
          WHERE t.tenant_id = $1 AND t.ref = '${summary.ref}'`,
      ),
    ).toBe(2);
  });

  it('after the workbook batch is undone, the same pull loads that ticket in full', async () => {
    await undoImport(db.router, tenantId, phoneBatch, 'test');
    const { stats } = await importRealExport(
      db.app,
      tenantId,
      { tickets: changed() },
      { keepHeld: true },
    );
    expect(stats).toMatchObject({
      imported: 1,
      heldElsewhere: [],
      changedSinceLoad: [all[0]?.ref],
    });
    expect(
      await count(
        `SELECT count(*) AS n FROM ticket_event e JOIN ticket t ON t.id = e.ticket_id
          WHERE t.tenant_id = $1 AND t.ref = '${summary.ref}'`,
      ),
    ).toBeGreaterThan(2);
  });

  it('the flag belongs to the import command only', () => {
    expect(parseCliArgs(['x.json', '--tenant', 'cosmos', '--keep-held'])).toMatchObject({
      mode: 'import',
      keepHeld: true,
    });
    expect(parseCliArgs(['x.json', '--tenant', 'cosmos'])).not.toHaveProperty('keepHeld');
    expect(() =>
      parseCliArgs([
        'undo',
        '11111111-1111-4111-8111-111111111111',
        '--tenant',
        'c',
        '--operator',
        'o',
        '--keep-held',
      ]),
    ).toThrow(/import only/);
  });
});
