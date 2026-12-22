import { readFileSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { connect } from '../apps/server/src/seed/legacy-load.js';
import { loadPmChecklists, pmChecklistsLines } from '../apps/server/src/seed/pm-checklists-load.js';
import { parsePmToolkit } from '../apps/server/src/seed/pm-toolkit.js';
import { writeDatabaseUrl } from './import-cli.js';

/**
 * `pnpm pm:checklists <pm_report_tool.html> --tenant <slug> [--apply] [--allow-remote] [--production-confirm]`
 *
 * Puts the plant's PM form (CE-MTN-F-10) on each machine's PM plan, from the plant's PM report tool (ADR 0275).
 * Dry run without `--apply`. The tool's staff list and serial numbers are never read. `DATABASE_URL` is the app login.
 */
const USAGE =
  'usage: pm:checklists <pm_report_tool.html> --tenant <slug> [--apply] [--allow-remote] [--production-confirm]';

export interface Args {
  file: string;
  tenant: string;
  apply: boolean;
  allowRemote: boolean;
  productionConfirm: boolean;
}

const FLAGS = new Set(['--apply', '--allow-remote', '--production-confirm']);

export function parseArgs(argv: readonly string[]): Args {
  const files: string[] = [];
  let tenant: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--tenant') {
      tenant = argv[i + 1];
      if (!tenant || tenant.startsWith('--')) throw new Error(`--tenant needs a value\n${USAGE}`);
      i += 1;
    } else if (!arg.startsWith('--')) files.push(arg);
    else if (!FLAGS.has(arg)) throw new Error(`unknown flag ${arg}\n${USAGE}`);
  }
  if (!tenant || files.length !== 1) throw new Error(USAGE);
  return {
    file: files[0]!,
    tenant,
    apply: argv.includes('--apply'),
    allowRemote: argv.includes('--allow-remote'),
    productionConfirm: argv.includes('--production-confirm'),
  };
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  const url = writeDatabaseUrl(args, USAGE);
  if (statSync(args.file).size > 5_000_000) throw new Error('the tool page is over 5 MB');
  const toolkit = parsePmToolkit(readFileSync(args.file, 'utf8'));
  const { pool, tenant } = await connect(url, args.tenant, args.allowRemote);
  try {
    const result = await loadPmChecklists(pool, tenant.id, toolkit, { apply: args.apply });
    for (const line of pmChecklistsLines(result)) console.log(line);
    if (result.unknownMachines.length > 0) process.exitCode = 1;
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
