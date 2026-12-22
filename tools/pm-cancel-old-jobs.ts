import { pathToFileURL } from 'node:url';
import { findLogin, grantsOf } from '../apps/server/src/modules/identity/index.js';
import { cancelOldPmJobs } from '../apps/server/src/modules/tickets/index.js';
import { connect } from '../apps/server/src/seed/legacy-load.js';
import { writeDatabaseUrl } from './import-cli.js';

/**
 * `pnpm pm:cancel-old-jobs --tenant <slug> --admin <username> --refs WR-1,WR-2 [--apply] [--allow-remote] [--production-confirm]`
 *
 * Cancels PM jobs the old nightly job raised (ADR 0096), as the named admin, through the Desk's own Cancel: each keeps
 * its history, gets the reason and an audit line. A job whose work started, or that is not a PM job, is left alone.
 * Dry run without `--apply`. Prints refs and results only.
 */
const USAGE =
  'usage: pm:cancel-old-jobs --tenant <slug> --admin <username> --refs <ref,ref,...> [--apply] [--allow-remote] [--production-confirm]';
export const REASON =
  'Raised by the old nightly PM job; this PM is held on its planned date in PM dates (ADR 0096).';

export interface Args {
  tenant: string;
  admin: string;
  refs: string[];
  apply: boolean;
  allowRemote: boolean;
  productionConfirm: boolean;
}

const VALUED = new Set(['--tenant', '--admin', '--refs']);
const FLAGS = new Set(['--apply', '--allow-remote', '--production-confirm']);

export function parseArgs(argv: readonly string[]): Args {
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (VALUED.has(arg)) {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value\n${USAGE}`);
      values.set(arg, value);
      i += 1;
    } else if (!FLAGS.has(arg)) throw new Error(`unknown argument ${arg}\n${USAGE}`);
  }
  const refs = (values.get('--refs') ?? '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);
  const tenant = values.get('--tenant');
  const admin = values.get('--admin');
  if (!tenant || !admin || refs.length === 0) throw new Error(USAGE);
  return {
    tenant,
    admin,
    refs,
    apply: argv.includes('--apply'),
    allowRemote: argv.includes('--allow-remote'),
    productionConfirm: argv.includes('--production-confirm'),
  };
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  const url = writeDatabaseUrl(args, USAGE);
  const { pool, tenant } = await connect(url, args.tenant, args.allowRemote);
  try {
    const login = await findLogin(pool, tenant.id, args.admin);
    if (!login || login.disabled_at || login.role !== 'admin')
      throw new Error('--admin must name an active admin login of this plant');
    const actor = {
      loginId: login.id as string,
      role: 'admin',
      shared: Boolean(login.shared),
      personId: (login.person_id as string | null) ?? null,
      cell: (login.cell as string | null) ?? null,
      grants: grantsOf(login as { role: string; capabilities?: string[] | null }),
    };
    const lines = await cancelOldPmJobs(pool, tenant.id, actor, {
      refs: args.refs,
      reason: REASON,
      apply: args.apply,
    });
    for (const line of lines)
      console.log(`${line.ref}: ${line.result}${line.detail ? ` (${line.detail})` : ''}`);
    const cancelled = lines.filter((l) => l.result === 'cancelled').length;
    console.log(`cancelled ${cancelled} of ${lines.length}`);
    console.log(args.apply ? 'APPLIED.' : 'DRY RUN: nothing written. Add --apply to write.');
    if (lines.some((l) => l.result === 'refused')) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
