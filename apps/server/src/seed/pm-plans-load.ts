import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Pool } from 'pg';
import { lockTenantBySlug, tenantInfo } from '../modules/identity/index.js';
import { insertMissingPmPlans, type PmPlanTopUp } from '../modules/plant/seed.js';
import { SEED_FILES } from './cosmos.js';
import { PM_WORKBOOK_AS_OF, mapPmPlans, type PmWorkbook } from './pm-plans.js';

export interface PmPlansLoad extends PmPlanTopUp {
  /** Plans the workbook gives (one per machine). */
  plans: number;
  dryRun: boolean;
}

/**
 * Loads the workbook's PM plans into a customer that already exists, for the machines that have no plan yet
 * (`pnpm seed:pm-plans`). Unlike `seed:cosmos` it replaces nothing and touches no other table: a machine that
 * already holds a plan keeps it, so running it twice adds nothing the second time. A dry run counts and rolls back.
 */
export async function loadPmPlans(
  pool: Pool,
  options: { tenant?: string; pmPath?: string; dryRun?: boolean } = {},
): Promise<PmPlansLoad> {
  const slug = options.tenant ?? 'cosmos';
  const workbook = JSON.parse(readFileSync(options.pmPath ?? SEED_FILES.pm, 'utf8')) as PmWorkbook;
  const { plans } = mapPmPlans(workbook, { asOf: PM_WORKBOOK_AS_OF });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const tenant = await lockTenantBySlug(client, slug);
    if (!tenant) throw new Error(`pm-plans: no customer "${slug}"; run seed:cosmos first`);
    // Row security filters every login but a superuser: name the tenant for this transaction.
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    // A plan's clock anchor is a plant-local midnight: the customer's own zone.
    const { time_zone } = await tenantInfo(client, tenant.id);
    const result = await insertMissingPmPlans(client, tenant.id, plans, time_zone);
    await client.query(options.dryRun ? 'ROLLBACK' : 'COMMIT');
    return { ...result, plans: plans.length, dryRun: options.dryRun === true };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Says why the load failed in one line. A refused database connection arrives as an AggregateError whose own message
 * is empty (Node tries ::1 and 127.0.0.1 in turn), so the code and the inner errors carry the reason.
 */
export function describeFailure(error: unknown): string {
  const text = failureText(error);
  return text.includes('ECONNREFUSED')
    ? `${text}. Nothing is listening at DATABASE_URL: is the tunnel open, and is OWNER_URL set in this terminal?`
    : text;
}

function failureText(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const code = (error as { code?: unknown }).code;
  const inner =
    error instanceof AggregateError ? error.errors.map((e: unknown) => failureText(e)) : [];
  const parts = [error.message, typeof code === 'string' ? code : '', ...inner].filter(Boolean);
  return parts.length ? [...new Set(parts)].join('; ') : error.name;
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL)
    throw new Error(
      'DATABASE_URL is empty: set OWNER_URL in this terminal first (infra/STAGING.md part 2)',
    );
  const args = process.argv.slice(2);
  const at = args.indexOf('--tenant');
  const tenant = at >= 0 ? args[at + 1] : undefined;
  // A bare `--tenant` must not fall back to Cosmos: name the customer or leave the flag out.
  if (at >= 0 && (!tenant || tenant.startsWith('--')))
    throw new Error('pm-plans: --tenant needs a customer slug, e.g. --tenant cosmos');
  const dryRun = args.includes('--dry-run');
  const { Pool } = await import('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const report = await loadPmPlans(pool, {
      ...(tenant ? { tenant } : {}),
      dryRun,
      ...(process.env.PM_WORKBOOK_FILE ? { pmPath: resolve(process.env.PM_WORKBOOK_FILE) } : {}),
    });
    console.log(
      `${report.dryRun ? 'dry run, nothing written: ' : ''}PM plans in the workbook ${report.plans}; ` +
        `added ${report.added}; kept (machine already had a plan) ${report.kept}; ` +
        `unknown machine ${report.unknown.length}${report.unknown.length ? ` (${report.unknown.join(', ')})` : ''}`,
    );
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(`pm-plans load failed: ${describeFailure(error)}`);
    process.exitCode = 1;
  });
}
