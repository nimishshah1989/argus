import { pathToFileURL } from 'node:url';
import { faultRereadLines, rereadFaultCodes } from '../apps/server/src/modules/tickets/index.js';
import { connect } from '../apps/server/src/seed/legacy-load.js';
import { withTenant } from '../packages/db/src/index.js';
import { failed, writeDatabaseUrl, writeFlags } from './import-cli.js';

/**
 * `pnpm codes:read --tenant <slug> [--apply] [--allow-remote] [--production-confirm]`
 *
 * Fills the part and fault codes on breakdown reports the app has not read yet, or read with an older reader
 * (ADR 0330). Only codes the reader is sure of are stored, marked as read by the app; codes a person picked are never
 * touched, and the report's words never change. Without `--apply` it is a dry run: it prints how many reports would
 * get a code and the count per code, and writes nothing. A second `--apply` writes nothing. `DATABASE_URL` is the
 * app login; a host other than this machine needs `--allow-remote`, and writing needs `APP_ENV=staging` or
 * `--production-confirm`, like `cutover:import`. On Cosmos it runs only with the product owner's yes.
 */
const USAGE = 'usage: codes:read --tenant <slug> [--apply] [--allow-remote] [--production-confirm]';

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
    ...writeFlags(rest),
  };
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  const url = writeDatabaseUrl(args, USAGE);
  const { pool, tenant } = await connect(url, args.tenant, args.allowRemote);
  try {
    const result = await withTenant(pool, tenant.id, (client) =>
      rereadFaultCodes(client, tenant.id, { apply: args.apply }),
    );
    for (const line of faultRereadLines(result)) console.log(line);
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch(failed('codes read'));
}
