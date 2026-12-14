import { pathToFileURL } from 'node:url';
import { collectNamesFor } from '../apps/server/src/modules/spares/index.js';
import { connect } from '../apps/server/src/seed/legacy-load.js';

/**
 * `pnpm spares:collect --tenant <slug> [--apply] [--allow-remote] [--production-confirm]`
 *
 * Reads the spare text already stored on the plant's own breakdown reports and puts every spelling that no spare
 * carries into the storekeeper's queue, as a name that waits (ADR 0090, point 6). It needs no file. It writes names
 * only, never a line or a quantity, and a second run adds nothing. Without `--apply` it only counts. `DATABASE_URL` is
 * the app login; a host other than this machine needs `--allow-remote`, and writing needs `APP_ENV=staging` or
 * `--production-confirm`, like `cutover:import`.
 */
const USAGE =
  'usage: spares:collect --tenant <slug> [--apply] [--allow-remote] [--production-confirm]';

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
  const rest = argv.filter((_, index) => index !== at && index !== at + 1);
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

/** What the run says: counts only, never a spare name, so the output can be pasted anywhere. */
export function resultLine(
  result: { spellings: number; known: number; added: number },
  apply: boolean,
): string {
  const head = `${result.spellings} spellings in the reports; ${result.known} already belong to a spare or wait in the queue`;
  return apply
    ? `APPLIED: ${head}; ${result.added} added to the queue. A second run would add nothing.`
    : `DRY RUN: ${head}; ${result.added} to add. Nothing was written; run again with --apply.`;
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  if (args.apply && process.env.APP_ENV !== 'staging' && !args.productionConfirm)
    throw new Error('--apply requires APP_ENV=staging or --production-confirm');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error(`DATABASE_URL is required\n${USAGE}`);
  const { pool, tenant } = await connect(url, args.tenant, args.allowRemote);
  try {
    const result = await collectNamesFor(pool, tenant.id, args.apply);
    console.log(resultLine(result, args.apply));
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    // A refused connection is an AggregateError with an empty message: its code and inner errors say why.
    const inner = error instanceof AggregateError ? error.errors.map(String) : [];
    const code = (error as { code?: unknown } | null)?.code;
    const parts = [error instanceof Error ? error.message : String(error), code, ...inner];
    console.error([...new Set(parts.filter(Boolean))].join('; '));
    process.exitCode = 1;
  });
}
