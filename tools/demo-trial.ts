import { pathToFileURL } from 'node:url';
import { buildApp } from '../apps/server/src/app.js';
import { createPool } from '../apps/server/src/kernel/index.js';
import { assertAppApiRole } from '../apps/server/src/modules/imports/index.js';
import { assertLocalUrl } from '../apps/server/src/seed/legacy-load.js';
import { DEMO_FLOOR_PHONE, demoPeople } from '../apps/server/src/seed/demo-data.js';
import {
  assertDemoAllowed,
  createDemo,
  demoLines,
  type DemoCompany,
  type DemoOptions,
} from '../apps/server/src/seed/demo-load.js';
import {
  DEFAULT_DAYS,
  assertDays,
  assertTrialSlug,
  endTrial,
  extendTrial,
  lastDayFor,
  listTrials,
  sweepTrials,
  trialPassword,
  trialSlug,
} from '../apps/server/src/seed/demo-trials.js';

/**
 * Prospects' trials on the demo server (infra/DEMO.md, "Prospect trials"). On the server: `sudo /opt/demo/reset.sh trial <command>` (infra/DEMO.md).
 */
const USAGE =
  'usage: demo-trial new "<prospect name>" [--days N] [--slug <address>] [--allow-remote]\n' +
  '       demo-trial extend <address> [--days N]\n' +
  '       demo-trial end <address>\n' +
  '       demo-trial list | sweep | live-addresses\n' +
  'needs MIGRATION_DATABASE_URL (the owner login); new also DATABASE_URL (the app login)';

export type TrialArgs =
  | { command: 'new'; name: string; slug: string; days: number; allowRemote: boolean }
  | { command: 'extend'; slug: string; days: number; allowRemote: boolean }
  | { command: 'end'; slug: string; allowRemote: boolean }
  | { command: 'list' | 'sweep' | 'live-addresses'; allowRemote: boolean };

const daysOf = (text: string | undefined): number => {
  const days = Number(text);
  assertDays(days);
  return days;
};

const BARE = new Set(['list', 'sweep', 'live-addresses']);

interface Flags {
  days: number;
  slug: string | null;
  allowRemote: boolean;
}

function readFlags(flags: readonly string[]): Flags {
  const read: Flags = { days: DEFAULT_DAYS, slug: null, allowRemote: false };
  for (let i = 0; i < flags.length; i += 1) {
    if (flags[i] === '--allow-remote') read.allowRemote = true;
    else if (flags[i] === '--days') read.days = daysOf(flags[(i += 1)]);
    else if (flags[i] === '--slug' && flags[i + 1]) read.slug = flags[(i += 1)] as string;
    else throw new Error(USAGE);
  }
  return read;
}

function newTrialArgs(text: string, flags: Flags): TrialArgs {
  const name = text.trim().replace(/\s+/g, ' ');
  if (name.length > 80) throw new Error('trial: the prospect name is longer than 80 characters');
  if (flags.slug) assertTrialSlug(flags.slug);
  const { days, allowRemote } = flags;
  return { command: 'new', name, slug: flags.slug ?? trialSlug(name), days, allowRemote };
}

export function parseTrialArgs(argv: readonly string[]): TrialArgs {
  const [command = '', first, ...rest] = argv;
  if (BARE.has(command)) {
    const { allowRemote } = readFlags(argv.slice(1));
    return { command: command as 'list', allowRemote };
  }
  if (!first?.trim() || first.startsWith('--')) throw new Error(USAGE);
  const flags = readFlags(rest);
  if (command === 'new') return newTrialArgs(first, flags);
  if (command === 'extend')
    return { command, slug: first, days: flags.days, allowRemote: flags.allowRemote };
  if (command === 'end') return { command, slug: first, allowRemote: flags.allowRemote };
  throw new Error(USAGE);
}

/** Today on the plant's clock (India, no daylight saving). */
function plantToday(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

/** What the prospect is sent: one line per login they may want, by what the person does. */
export function loginLines(password: string): string[] {
  const shown = ['admin', 'head', 'supervisor', 'technician', 'operator', 'plant_head', 'board'];
  const people = demoPeople().people.filter((p) => p.login);
  const lines = shown.flatMap((role) => {
    const person = people.find((p) => p.login?.role === role);
    return person ? [`  ${person.login?.username.padEnd(8)} ${person.title ?? role}`] : [];
  });
  const phone = `  ${DEMO_FLOOR_PHONE.username.padEnd(8)} Shared floor phone (asks who is using it)`;
  return ['logins (all with the same password):', ...lines, phone, `password: ${password}`];
}

function remoteChecked(url: string, name: string, allowRemote: boolean): string {
  try {
    assertLocalUrl(url, allowRemote);
  } catch (error) {
    const said = error instanceof Error ? error.message : 'DATABASE_URL is not allowed';
    throw new Error(said.replace('DATABASE_URL', name), { cause: error });
  }
  return url;
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseTrialArgs(argv);
  const { MIGRATION_DATABASE_URL: ownerUrl, DATABASE_URL: appUrl } = process.env;
  if (!ownerUrl || (args.command === 'new' && !appUrl)) throw new Error(USAGE);
  const owner = createPool(remoteChecked(ownerUrl, 'MIGRATION_DATABASE_URL', args.allowRemote));
  const today = plantToday();
  try {
    if (args.command === 'new')
      await createTrial(
        owner,
        remoteChecked(appUrl as string, 'DATABASE_URL', args.allowRemote),
        args,
        today,
      );
    else for (const line of await manage(owner, args, today)) console.log(line);
  } finally {
    await owner.end();
  }
}

type Owner = ReturnType<typeof createPool>;

/** Every command but `new`: what it printed, one line each. */
async function manage(owner: Owner, args: TrialArgs, today: string): Promise<string[]> {
  switch (args.command) {
    case 'list': {
      const trials = await listTrials(owner);
      if (trials.length === 0) return ['no trials'];
      return trials.map((t) => `${t.slug}\t${t.name}\tlast day ${t.lastDay}\t${t.status}`);
    }
    case 'live-addresses':
      return (await listTrials(owner)).filter((t) => t.status === 'active').map((t) => t.slug);
    case 'sweep': {
      const { stopped, deleted } = await sweepTrials(owner, today);
      return [
        `trials stopped: ${stopped.join(', ') || 'none'}; deleted: ${deleted.join(', ') || 'none'}`,
      ];
    }
    case 'end':
      await endTrial(owner, args.slug);
      return [`trial ${args.slug}: deleted`];
    case 'extend': {
      const t = await extendTrial(owner, args.slug, args.days, today);
      return [`trial ${t.slug}: logins work through ${t.lastDay}`];
    }
    default:
      return [];
  }
}

async function createTrial(
  owner: Owner,
  appUrl: string,
  args: { name: string; slug: string; days: number },
  today: string,
): Promise<void> {
  const company: DemoCompany = {
    slug: args.slug,
    name: args.name,
    lastDay: lastDayFor(today, args.days),
  };
  const password = trialPassword();
  const options: DemoOptions = { asOf: today, password, reset: false, live: true, company };
  assertDemoAllowed(process.env, options);
  const app = createPool(appUrl);
  try {
    await assertAppApiRole(app);
    const report = await createDemo({ owner, app, buildApp }, options);
    for (const line of demoLines(report, company)) console.log(line);
    if (report.batchStatus !== 'done') {
      process.exitCode = 1;
      return;
    }
    console.log(`trial: ${company.slug}`);
    console.log(
      `logins work through ${company.lastDay} (India time); deleted the night after next`,
    );
    for (const line of loginLines(password)) console.log(line);
  } finally {
    await app.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'trial failed');
    process.exitCode = 1;
  });
}
