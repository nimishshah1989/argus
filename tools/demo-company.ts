import { pathToFileURL } from 'node:url';
import { buildApp } from '../apps/server/src/app.js';
import { createPool } from '../apps/server/src/kernel/index.js';
import { assertAppApiRole } from '../apps/server/src/modules/imports/index.js';
import { assertLocalUrl } from '../apps/server/src/seed/legacy-load.js';
import { DEMO_MACHINES } from '../apps/server/src/seed/demo-data.js';
import {
  assertDemoAllowed,
  createDemo,
  demoLines,
  type DemoOptions,
} from '../apps/server/src/seed/demo-load.js';

const USAGE =
  'usage: pnpm demo:create [--as-of YYYY-MM-DD] [--allow-remote] [--machines N --years N]\n' +
  '       pnpm demo:reset  [--as-of YYYY-MM-DD] [--allow-remote] [--machines N --years N]\n' +
  '       (--machines N>=36 / --years build a bigger invented plant for load tests; pnpm load:plant = Cosmos size)\n' +
  'needs MIGRATION_DATABASE_URL (the owner login), DATABASE_URL (the app login) and DEMO_PASSWORD';

export interface DemoArgs {
  reset: boolean;
  asOf: string | null;
  allowRemote: boolean;
  /** Present only when `--machines` or `--years` was given: a load-test plant (see `DemoOptions.size`). */
  size?: { times: number; days: number };
}

/** A fleet factor: every fleet keeps at least one machine, so a plant smaller than the demo cannot be asked for. */
const atLeastDemo = (machines: number): number => {
  if (machines < DEMO_MACHINES) throw new Error(USAGE);
  return machines / DEMO_MACHINES;
};

const whole = (text: string | undefined, most: number): number => {
  const n = Number(text);
  if (!Number.isInteger(n) || n < 1 || n > most) throw new Error(USAGE);
  return n;
};

export function parseArgs(argv: readonly string[]): DemoArgs {
  const [mode, ...rest] = argv;
  if (mode !== 'create' && mode !== 'reset') throw new Error(USAGE);
  const args: DemoArgs = { reset: mode === 'reset', asOf: null, allowRemote: false };
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--allow-remote') args.allowRemote = true;
    else if (rest[i] === '--as-of' && rest[i + 1]) args.asOf = rest[(i += 1)] as string;
    else if (rest[i] === '--machines')
      args.size = { days: 365, ...args.size, times: atLeastDemo(whole(rest[(i += 1)], 2000)) };
    else if (rest[i] === '--years')
      args.size = { times: 1, ...args.size, days: whole(rest[(i += 1)], 10) * 365 };
    else throw new Error(USAGE);
  }
  return args;
}

/** Today on the plant's clock (India, no daylight saving). */
function plantToday(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseArgs(argv);
  const {
    MIGRATION_DATABASE_URL: ownerUrl,
    DATABASE_URL: appUrl,
    DEMO_PASSWORD: password,
  } = process.env;
  if (!ownerUrl || !appUrl || !password) throw new Error(USAGE);
  const options: DemoOptions = {
    asOf: args.asOf ?? plantToday(),
    password,
    reset: args.reset,
    live: true,
    ...(args.size && { size: args.size }),
  };
  assertDemoAllowed(process.env, options);
  for (const [name, url] of [
    ['MIGRATION_DATABASE_URL', ownerUrl],
    ['DATABASE_URL', appUrl],
  ] as const) {
    try {
      assertLocalUrl(url, args.allowRemote);
    } catch (error) {
      const said = error instanceof Error ? error.message : 'DATABASE_URL is not allowed';
      throw new Error(said.replace('DATABASE_URL', name), { cause: error });
    }
  }
  const owner = createPool(ownerUrl);
  const app = createPool(appUrl);
  try {
    await assertAppApiRole(app);
    const report = await createDemo({ owner, app, buildApp }, options);
    for (const line of demoLines(report)) console.log(line);
    if (report.batchStatus !== 'done') process.exitCode = 1;
  } finally {
    await owner.end();
    await app.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'demo failed');
    process.exitCode = 1;
  });
}
