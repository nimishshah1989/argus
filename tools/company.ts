import { pathToFileURL } from 'node:url';
import { createPool } from '../apps/server/src/kernel/index.js';
import {
  createCompany,
  listCompanies,
  type NewCompany,
} from '../apps/server/src/seed/company-new.js';
import { assertLocalUrl } from '../apps/server/src/seed/legacy-load.js';
import { failed } from './import-cli.js';

/**
 * A paying company on the shared server (infra/COMPANIES.md).
 *
 *   pnpm company:new <slug> "<Company name>" --admin "<Admin name>" [--phone <mobile>] [--username admin|<email>]
 *                    [--language en|gu|hi] [--allow-remote] [--production-confirm]
 *   pnpm company:list [--allow-remote]
 *
 * `new` makes an empty company with one admin login and prints its one-time password once; the admin changes it at the
 * first sign-in. `MIGRATION_DATABASE_URL` is the database owner's login. A host other than this machine needs
 * `--allow-remote`, and writing anywhere but a local or staging database needs `--production-confirm`.
 */
const USAGE =
  'usage: company:new <slug> "<Company name>" --admin "<Admin name>" [--phone <mobile>] [--username admin|<email>]\n' +
  '                   [--language en|gu|hi] [--allow-remote] [--production-confirm]\n' +
  '       company:list [--allow-remote]\n' +
  'needs MIGRATION_DATABASE_URL (the owner login)';

export type CompanyArgs =
  | { command: 'new'; company: NewCompany; allowRemote: boolean; productionConfirm: boolean }
  | { command: 'list'; allowRemote: boolean };

const VALUED = new Set(['--admin', '--phone', '--username', '--language']);
const BARE = new Set(['--allow-remote', '--production-confirm']);

function readFlags(argv: readonly string[]): { values: Map<string, string>; bare: Set<string> } {
  const values = new Map<string, string>();
  const bare = new Set<string>();
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i] as string;
    if (BARE.has(flag) && !bare.has(flag)) bare.add(flag);
    else if (VALUED.has(flag) && !values.has(flag) && argv[i + 1] && !argv[i + 1]!.startsWith('--'))
      values.set(flag, argv[(i += 1)] as string);
    else throw new Error(`unknown or repeated argument ${flag}\n${USAGE}`);
  }
  return { values, bare };
}

function newCompanyArgs(rest: readonly string[]): CompanyArgs {
  const [slug, name, ...flags] = rest;
  if (!slug || !name || slug.startsWith('--') || name.startsWith('--')) throw new Error(USAGE);
  const { values, bare } = readFlags(flags);
  const admin = values.get('--admin');
  if (!admin) throw new Error(`--admin "<Admin name>" is required\n${USAGE}`);
  return {
    command: 'new',
    company: {
      slug,
      name,
      language: (values.get('--language') ?? 'en') as NewCompany['language'],
      admin: {
        name: admin,
        phone: values.get('--phone') ?? null,
        username: values.get('--username') ?? 'admin',
      },
    },
    allowRemote: bare.has('--allow-remote'),
    productionConfirm: bare.has('--production-confirm'),
  };
}

export function parseCompanyArgs(argv: readonly string[]): CompanyArgs {
  const [command, ...rest] = argv;
  if (command === 'new') return newCompanyArgs(rest);
  if (command !== 'list') throw new Error(USAGE);
  const { values, bare } = readFlags(rest);
  if (values.size > 0 || bare.has('--production-confirm')) throw new Error(USAGE);
  return { command, allowRemote: bare.has('--allow-remote') };
}

/** A local database is anyone's to write; staging says so in APP_ENV; anything else is a real company's server. */
export function assertWriteAllowed(
  args: { allowRemote: boolean; productionConfirm: boolean },
  env: { APP_ENV?: string },
): void {
  if (args.allowRemote && env.APP_ENV !== 'staging' && !args.productionConfirm)
    throw new Error(
      'company:new on a remote database needs APP_ENV=staging or --production-confirm',
    );
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseCompanyArgs(argv);
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error(USAGE);
  try {
    assertLocalUrl(url, args.allowRemote);
  } catch (error) {
    const said = error instanceof Error ? error.message : 'DATABASE_URL is not allowed';
    throw new Error(said.replace('DATABASE_URL', 'MIGRATION_DATABASE_URL'), { cause: error });
  }
  if (args.command === 'new') assertWriteAllowed(args, process.env);
  const owner = createPool(url);
  try {
    if (args.command === 'list') {
      for (const c of await listCompanies(owner))
        console.log(`${c.slug}\t${c.name}\t${c.plan}\t${c.status}`);
      return;
    }
    const made = await createCompany(owner, args.company);
    console.log(`company ${made.slug}: created, empty, with one admin login`);
    console.log(`  username: ${made.username}`);
    console.log(`  password: ${made.password}   (shown once; changed at the first sign-in)`);
    console.log('next: its address (infra/COMPANIES.md), then company setup at /settings/setup');
  } finally {
    await owner.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch(failed('company'));
}
