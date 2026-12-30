import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aiConfigFromEnv } from '../src/modules/ai/config.js';
import { gateRealCalls } from '../src/modules/ai/gates.js';
import { parseConsentArgs, recordConsent } from '../../../tools/ai-consent.js';
import { startTestDb, type TestDb } from './harness.js';

/** ADR 0381: a company's AI consent is recorded with its letter, may cover plate reading alone, and is audited. */
let db: TestDb;
let tenantId: string;
const letter = { bytes: Buffer.from('%PDF-1.4 signed letter'), mime: 'application/pdf' };
const keyed = aiConfigFromEnv({
  AI_PROVIDER: 'bedrock',
  AWS_BEARER_TOKEN_BEDROCK: 'fake-key-for-tests',
  AI_PRICE_INPUT_USD_PER_MTOK: '3',
  AI_PRICE_OUTPUT_USD_PER_MTOK: '15',
});

beforeAll(async () => {
  db = await startTestDb();
  const t = await db.admin.query<{ id: string }>(
    "INSERT INTO tenant (slug, name) VALUES ('acme', 'Acme Forgings') RETURNING id",
  );
  tenantId = t.rows[0]!.id;
  await db.admin.query(
    `INSERT INTO login (tenant_id, username, password_hash, role) VALUES
       ($1, 'boss', 'x', 'admin'), ($1, 'tech', 'x', 'technician')`,
    [tenantId],
  );
}, 120_000);
afterAll(async () => db.stop());

const gate = async (feature: 'machine_plate' | 'diagnosis') => {
  const tx = await db.admin.connect();
  try {
    return await gateRealCalls(tx, tenantId, keyed, feature);
  } finally {
    tx.release();
  }
};

describe('ai:consent', () => {
  it('reads its arguments and refuses a yes without its letter or date', () => {
    const args = parseConsentArgs([
      'acme',
      '--letter',
      'l.pdf',
      '--signed-on',
      '2026-12-30',
      '--by',
      'boss',
      '--features',
      'machine_plate',
    ]);
    expect(args).toMatchObject({
      slug: 'acme',
      by: 'boss',
      features: ['machine_plate'],
      withdraw: false,
    });
    expect(() => parseConsentArgs(['acme', '--by', 'boss'])).toThrow(/--letter/);
    expect(() =>
      parseConsentArgs(['acme', '--withdraw', '--by', 'boss', '--letter', 'l.pdf']),
    ).toThrow();
    expect(() =>
      parseConsentArgs([
        'acme',
        '--letter',
        'l.pdf',
        '--signed-on',
        '2026-12-30',
        '--by',
        'b',
        '--features',
        'x',
      ]),
    ).toThrow(/unknown x/);
  });

  it('only lets an admin record it', async () => {
    const args = parseConsentArgs([
      'acme',
      '--letter',
      'l.pdf',
      '--signed-on',
      '2026-12-30',
      '--by',
      'tech',
    ]);
    await expect(recordConsent(db.admin, args, letter)).rejects.toThrow(/not an admin/);
    expect(await gate('machine_plate')).toBe('no_consent');
  });

  it('a letter for plate reading alone opens plate reading and nothing else, kept with its letter and audited', async () => {
    const args = parseConsentArgs([
      'acme',
      '--letter',
      'l.pdf',
      '--signed-on',
      '2026-12-30',
      '--by',
      'boss',
      '--features',
      'machine_plate',
    ]);
    const saved = await recordConsent(db.admin, args, letter);
    expect(saved).toMatchObject({ status: 'granted', features: ['machine_plate'] });
    expect(await gate('machine_plate')).toBeNull();
    expect(await gate('diagnosis')).toBe('no_consent');
    const file = await db.admin.query('SELECT kind, name FROM file WHERE id = $1', [saved.fileId]);
    expect(file.rows[0]).toEqual({ kind: 'document', name: 'AI consent letter' });
    const trail = await db.admin.query(
      "SELECT action FROM audit_log WHERE tenant_id = $1 AND action LIKE 'ai.consent.%'",
      [tenantId],
    );
    expect(trail.rows.map((r) => r.action)).toEqual(['ai.consent.record']);
  });

  it('withdrawing closes it on the next call', async () => {
    await recordConsent(db.admin, parseConsentArgs(['acme', '--withdraw', '--by', 'boss']), null);
    expect(await gate('machine_plate')).toBe('no_consent');
  });
});
