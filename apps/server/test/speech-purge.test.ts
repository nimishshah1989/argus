import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runRetentionJob } from '../src/retention.js';
import { startTestDb, type TestDb } from './harness.js';

/** The fake clock: the job gets this instant, so "90 days ago" is exact. */
const NOW = new Date('2027-06-15T03:00:00Z');
const DAY = 86_400_000;
const ago = (days: number, extraMs = 0): Date => new Date(NOW.getTime() - days * DAY - extraMs);

const A = 'a1000000-0000-0000-0000-000000000001';
const B = 'b1000000-0000-0000-0000-000000000001';

let db: TestDb;

beforeAll(async () => {
  db = await startTestDb();
  for (const [id, slug] of [
    [A, 'alpha'],
    [B, 'bravo'],
  ])
    await db.admin.query('INSERT INTO tenant (id, slug, name) VALUES ($1, $2, $2)', [id, slug]);
}, 180_000);

afterAll(async () => {
  await db.stop();
});

async function file(tenantId: string, name: string, kind: string, createdAt: Date): Promise<void> {
  await db.admin.query(
    `INSERT INTO file (tenant_id, kind, s3_key, mime, bytes, sha256, content, created_at)
     VALUES ($1, $2, $3, $4, 4, $5, $6, $7)`,
    [
      tenantId,
      kind,
      `db:${kind}/${name}`,
      kind === 'voice' ? 'audio/webm' : 'image/png',
      randomUUID().replaceAll('-', '').repeat(2),
      Buffer.from([1, 2, 3, 4]),
      createdAt,
    ],
  );
}

/** The files that still hold their bytes. */
const kept = async (tenantId: string): Promise<string[]> =>
  (
    await db.admin.query(
      'SELECT s3_key FROM file WHERE tenant_id = $1 AND content IS NOT NULL ORDER BY s3_key',
      [tenantId],
    )
  ).rows.map((r) => r.s3_key);

describe('speech.purge', () => {
  it('empties voice recordings over 90 days old, keeps the row, other files and other plants, and re-runs as a no-op', async () => {
    await file(A, 'old-91d', 'voice', ago(91));
    await file(A, 'just-past-90d', 'voice', ago(90, 1000));
    await file(A, 'exactly-90d', 'voice', ago(90));
    await file(A, 'new-89d', 'voice', ago(89));
    await file(A, 'old-logo', 'logo', ago(400));
    await file(B, 'other-plant-old', 'voice', ago(400));

    const run = () =>
      runRetentionJob(db.app, 'speech.purge', { now: NOW, allowFakeClock: true, tenantId: A });
    expect((await run()).affected).toBe(2);
    expect(await kept(A)).toEqual(['db:logo/old-logo', 'db:voice/exactly-90d', 'db:voice/new-89d']);
    expect(await kept(B)).toEqual(['db:voice/other-plant-old']);
    // The recording is gone; the row that says a note existed stays.
    const rows = await db.admin.query(
      "SELECT count(*)::int AS n FROM file WHERE tenant_id = $1 AND kind = 'voice'",
      [A],
    );
    expect(rows.rows[0].n).toBe(4);

    expect((await run()).affected).toBe(0);
  });
});
