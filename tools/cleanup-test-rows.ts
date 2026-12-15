import { pathToFileURL } from 'node:url';
import { assertProductionAccess } from '../apps/server/src/modules/imports/index.js';
import { cleanupLines, runCleanup } from '../apps/server/src/seed/cleanup.js';
import { connect } from '../apps/server/src/seed/legacy-load.js';

const USAGE =
  'usage: pnpm cleanup:test-rows --tenant <slug> --operator <name> [--stuck-after-hours 6] [--apply] ' +
  '[--allow-remote] [--production-confirm]';

export interface CleanupArgs {
  tenant: string;
  operator: string;
  stuckAfterHours: number;
  apply: boolean;
  allowRemote: boolean;
  productionConfirm: boolean;
}

const FLAGS = {
  '--apply': 'apply',
  '--allow-remote': 'allowRemote',
  '--production-confirm': 'productionConfirm',
} as const;
const VALUES = {
  '--tenant': 'tenant',
  '--operator': 'operator',
  '--stuck-after-hours': 'hours',
} as const;

export function parseArgs(argv: readonly string[]): CleanupArgs {
  const flags = { apply: false, allowRemote: false, productionConfirm: false };
  const values: { tenant?: string; operator?: string; hours?: string } = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] as string;
    if (arg in FLAGS) flags[FLAGS[arg as keyof typeof FLAGS]] = true;
    else if (arg in VALUES && argv[i + 1])
      values[VALUES[arg as keyof typeof VALUES]] = argv[(i += 1)];
    else throw new Error(USAGE);
  }
  const stuckAfterHours = Number(values.hours ?? 6);
  if (!values.tenant || !values.operator?.trim() || !(stuckAfterHours >= 1)) throw new Error(USAGE);
  return { tenant: values.tenant, operator: values.operator.trim(), stuckAfterHours, ...flags };
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error(`DATABASE_URL is required\n${USAGE}`);
  if (args.apply)
    assertProductionAccess(
      {
        mode: 'import',
        file: '',
        tenantSlug: args.tenant,
        productionConfirm: args.productionConfirm,
      },
      process.env.APP_ENV,
    );
  const { pool, tenant } = await connect(url, args.tenant, args.allowRemote);
  try {
    const result = await runCleanup(pool, tenant.id, args);
    for (const line of cleanupLines(result)) console.log(line);
  } finally {
    await pool.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'cleanup failed');
    process.exitCode = 1;
  });
}
