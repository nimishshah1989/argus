import { pathToFileURL } from 'node:url';
import { rereadFloorText, rereadLines } from '../apps/server/src/modules/tickets/index.js';
import { connect } from '../apps/server/src/seed/legacy-load.js';
import { withTenant } from '../packages/db/src/index.js';

/**
 * `pnpm glossary:backfill --tenant <slug> [--apply] [--allow-remote] [--production-confirm]`
 *
 * Stores the glossary's reading of every ticket's and close report's floor text beside the text (ADR 0106): the rows
 * written before readings were stored, and every row again after the glossary grows. Without `--apply` it is a dry
 * run: it reads the database, prints how many rows each field would get and the count per glossary term, and writes
 * nothing. The worker's own words are never changed, and a second `--apply` writes nothing. `DATABASE_URL` is the
 * app login; a host other than this machine needs `--allow-remote`, and writing needs `APP_ENV=staging` or
 * `--production-confirm`, like `cutover:import`.
 */
const USAGE =
  'usage: glossary:backfill --tenant <slug> [--apply] [--allow-remote] [--production-confirm]';

export interface Args {
  tenant: string;
  apply: boolean;
  allowRemote: boolean;
  productionConfirm: boolean;
}

export function parseArgs(argv: readonly string[]): Args {
  const flags = new Set(['--apply', '--allow-remote', '--production-confirm']);
  const at = argv.indexOf('--tenant');
  const tenant = at >= 0 ? argv[at + 1] : undefined;
  const rest = argv.filter((arg, index) => index !== at && index !== at + 1);
  const unknown = rest.find((arg) => !flags.has(arg));
  if (unknown) throw new Error(`unknown argument ${unknown}\n${USAGE}`);
  if (!tenant || tenant.startsWith('--')) throw new Error(USAGE);
  return {
    tenant,
    apply: rest.includes('--apply'),
    allowRemote: rest.includes('--allow-remote'),
    productionConfirm: rest.includes('--production-confirm'),
  };
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  if (args.apply && process.env.APP_ENV !== 'staging' && !args.productionConfirm)
    throw new Error('--apply requires APP_ENV=staging or --production-confirm');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error(`DATABASE_URL is required\n${USAGE}`);
  const { pool, tenant } = await connect(url, args.tenant, args.allowRemote);
  try {
    const result = await withTenant(pool, tenant.id, (client) =>
      rereadFloorText(client, tenant.id, { apply: args.apply }),
    );
    for (const line of rereadLines(result)) console.log(line);
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    // A refused connection is an AggregateError with an empty message: its code and inner errors carry the reason.
    const inner = error instanceof AggregateError ? error.errors.map(String) : [];
    const code = (error as { code?: unknown } | null)?.code;
    const parts = [error instanceof Error ? error.message : String(error), code, ...inner];
    console.error(`glossary backfill failed: ${[...new Set(parts.filter(Boolean))].join('; ')}`);
    process.exitCode = 1;
  });
}
