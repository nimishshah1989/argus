import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aiConfigFromEnv } from '../src/modules/ai/config.js';
import { gateRealCalls } from '../src/modules/ai/gates.js';
import { lookupReading, plateReading } from '../src/modules/ai/machine-photos/routes.js';
import { documentReading } from '../src/modules/imports/setup/document-routes.js';
import { startTestDb, type TestDb } from './harness.js';

/** ADR 0382: plate reading and the model lookup need no consent row; a company admin can switch them off. */
let db: TestDb;
let tenantId: string;
const bedrock = aiConfigFromEnv({
  AI_PROVIDER: 'bedrock',
  AWS_BEARER_TOKEN_BEDROCK: 'fake-key-for-tests',
  AI_PRICE_INPUT_USD_PER_MTOK: '4',
  AI_PRICE_OUTPUT_USD_PER_MTOK: '20',
});
// ADR 0383: the lookup runs on the Bedrock key.
const lookupEnv = {
  AI_PROVIDER: 'bedrock',
  AWS_BEARER_TOKEN_BEDROCK: 'fake-key-for-tests',
  AI_LOOKUP: 'on',
};

beforeAll(async () => {
  db = await startTestDb();
  const t = await db.admin.query<{ id: string }>(
    "INSERT INTO tenant (slug, name) VALUES ('acme', 'Acme Forgings') RETURNING id",
  );
  tenantId = t.rows[0]!.id;
}, 120_000);
afterAll(async () => db.stop());

async function inTx<T>(run: (tx: Parameters<typeof plateReading>[0]) => Promise<T>): Promise<T> {
  const tx = await db.admin.connect();
  try {
    return await run(tx);
  } finally {
    tx.release();
  }
}

describe('plate reading needs no consent row (ADR 0382)', () => {
  it('reads plates and looks models up for a company with no consent at all', async () => {
    expect(await inTx((tx) => plateReading(tx, tenantId, bedrock))).toEqual({
      available: true,
      reason: null,
    });
    expect(await inTx((tx) => gateRealCalls(tx, tenantId, bedrock, 'machine_plate'))).toBeNull();
    expect(await inTx((tx) => lookupReading(tx, tenantId, lookupEnv))).toEqual({
      available: true,
      reason: null,
    });
  });

  it('keeps the consent rule for every other AI feature', async () => {
    for (const feature of ['diagnosis', 'setup_read', 'manual_answer', 'manual_hint'] as const)
      expect(await inTx((tx) => gateRealCalls(tx, tenantId, bedrock, feature))).toBe('no_consent');
  });

  it('in production, ADR 0382 is the record for these two only: the others still need the residency record', async () => {
    const production = aiConfigFromEnv({
      APP_ENV: 'production',
      AI_PROVIDER: 'bedrock',
      AWS_BEARER_TOKEN_BEDROCK: 'fake-key-for-tests',
      AI_PRICE_INPUT_USD_PER_MTOK: '4',
      AI_PRICE_OUTPUT_USD_PER_MTOK: '20',
    });
    expect(production.residencyRecord).toBeNull();
    expect(await inTx((tx) => plateReading(tx, tenantId, production))).toEqual({
      available: true,
      reason: null,
    });
    const setup = await inTx((tx) => documentReading(tx, tenantId, production));
    expect(setup.available).toBe(false);
  });

  it('still reads plates only on Bedrock in India', async () => {
    const direct = aiConfigFromEnv({ ANTHROPIC_API_KEY: 'fake-key-for-tests' });
    const plate = await inTx((tx) => plateReading(tx, tenantId, direct));
    expect(plate.available).toBe(false);
  });

  it('a company admin can switch both off, and the reason says so', async () => {
    await db.admin.query(
      `INSERT INTO setting (tenant_id, key, value) VALUES ($1, 'features', '{"plateReading": false}')`,
      [tenantId],
    );
    const plate = await inTx((tx) => plateReading(tx, tenantId, bedrock));
    expect(plate).toEqual({ available: false, reason: expect.stringContaining('switched off') });
    const lookup = await inTx((tx) => lookupReading(tx, tenantId, lookupEnv));
    expect(lookup).toEqual({ available: false, reason: expect.stringContaining('switched off') });
  });
});
