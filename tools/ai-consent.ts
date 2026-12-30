import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Pool } from 'pg';
import {
  AI_FEATURES,
  aiConsentSchema,
  type AiConsent,
  type AiFeatureName,
} from '../packages/shared/src/ai.js';
import { createPool } from '../apps/server/src/kernel/index.js';
import { audit } from '../apps/server/src/modules/ops/index.js';
import { assertLocalUrl } from '../apps/server/src/seed/legacy-load.js';
import { assertWriteAllowed } from './company.js';
import { failed } from './import-cli.js';

/**
 * Records a company's written yes to AI (D22, ADR 0381), with the signed letter, as the setting `ai.consent`.
 *
 *   pnpm ai:consent <company slug> --letter <signed.pdf|.jpg|.png> --signed-on YYYY-MM-DD --by <admin username>
 *                   [--features machine_plate,diagnosis,...] [--wording <version>] [--allow-remote] [--production-confirm]
 *   pnpm ai:consent <company slug> --withdraw --by <admin username> [--allow-remote] [--production-confirm]
 *
 * `--features` limits the yes to what the letter names (plate reading alone: `machine_plate`); without it the letter
 * covers every AI feature. `--by` is the company's admin who received the letter (only an admin may record it). The
 * letter is kept in the company's files; the change is audited. `MIGRATION_DATABASE_URL` is the owner login.
 */
const USAGE =
  'usage: ai:consent <slug> --letter <file> --signed-on YYYY-MM-DD --by <admin username> [--features a,b] ' +
  '[--wording <version>] [--allow-remote] [--production-confirm]\n' +
  '       ai:consent <slug> --withdraw --by <admin username> [--allow-remote] [--production-confirm]';

const LETTER_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};
/** The file table keeps a document up to 10 MB. */
const MAX_LETTER_BYTES = 10_485_760;

export interface ConsentArgs {
  slug: string;
  by: string;
  withdraw: boolean;
  letter: string | null;
  signedOn: string | null;
  features: AiFeatureName[] | undefined;
  wording: string;
  allowRemote: boolean;
  productionConfirm: boolean;
}

const VALUED = new Set(['--letter', '--signed-on', '--by', '--features', '--wording']);
const BARE = new Set(['--withdraw', '--allow-remote', '--production-confirm']);

function readFlags(argv: readonly string[]): { values: Map<string, string>; bare: Set<string> } {
  const values = new Map<string, string>();
  const bare = new Set<string>();
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i] as string;
    const next = argv[i + 1];
    if (BARE.has(flag) && !bare.has(flag)) bare.add(flag);
    else if (VALUED.has(flag) && !values.has(flag) && next && !next.startsWith('--'))
      values.set(flag, argv[(i += 1)] as string);
    else throw new Error(`unknown or repeated argument ${flag}\n${USAGE}`);
  }
  return { values, bare };
}

function featuresOf(list: string | undefined): AiFeatureName[] | undefined {
  if (list === undefined) return undefined;
  const names = list.split(',').map((name) => name.trim());
  const known = new Set<string>(AI_FEATURES);
  const unknown = names.filter((name) => !known.has(name));
  if (unknown.length > 0 || names.length === 0)
    throw new Error(`--features: unknown ${unknown.join(', ')}; known: ${AI_FEATURES.join(', ')}`);
  return [...new Set(names)] as AiFeatureName[];
}

/** A withdrawal names no letter; a yes names its letter and the day it was signed. */
function checkShape(withdraw: boolean, values: Map<string, string>): void {
  const given = ['--letter', '--signed-on', '--features'].filter((flag) => values.has(flag));
  if (withdraw && given.length > 0)
    throw new Error(`--withdraw takes no letter, date or features\n${USAGE}`);
  const day = values.get('--signed-on') ?? '';
  if (!withdraw && (!values.has('--letter') || !/^\d{4}-\d{2}-\d{2}$/.test(day)))
    throw new Error(`--letter and --signed-on YYYY-MM-DD are required\n${USAGE}`);
}

export function parseConsentArgs(argv: readonly string[]): ConsentArgs {
  const [slug, ...rest] = argv;
  if (!slug || slug.startsWith('--')) throw new Error(USAGE);
  const { values, bare } = readFlags(rest);
  const by = values.get('--by');
  if (!by) throw new Error(`--by <admin username> is required\n${USAGE}`);
  const withdraw = bare.has('--withdraw');
  const letter = values.get('--letter') ?? null;
  const signedOn = values.get('--signed-on') ?? null;
  checkShape(withdraw, values);
  return {
    slug,
    by,
    withdraw,
    letter,
    signedOn,
    features: featuresOf(values.get('--features')),
    wording: values.get('--wording') ?? 'ai-consent-2026-12-30',
    allowRemote: bare.has('--allow-remote'),
    productionConfirm: bare.has('--production-confirm'),
  };
}

export interface Letter {
  bytes: Buffer;
  mime: string;
}

export async function readLetter(path: string): Promise<Letter> {
  const mime = LETTER_TYPES[extname(path).toLowerCase()];
  if (!mime) throw new Error('--letter must be a .pdf, .jpg or .png file');
  const bytes = await readFile(path);
  if (bytes.length === 0 || bytes.length > MAX_LETTER_BYTES)
    throw new Error('--letter must be a file of at most 10 MB');
  return { bytes, mime };
}

type Tx = { query: Pool['query'] };

async function companyAndAdmin(tx: Tx, slug: string, by: string) {
  const company = await tx.query<{ id: string }>('SELECT id FROM tenant WHERE slug = $1', [slug]);
  const tenantId = company.rows[0]?.id;
  if (!tenantId) throw new Error(`no company ${slug}`);
  await tx.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
  const admin = await tx.query<{ id: string; person_id: string | null }>(
    "SELECT id, person_id FROM login WHERE tenant_id = $1 AND username = $2 AND role = 'admin' AND disabled_at IS NULL",
    [tenantId, by],
  );
  const loginId = admin.rows[0]?.id;
  if (!loginId)
    throw new Error(`${by} is not an admin of ${slug}: only an admin may record AI consent`);
  return { tenantId, loginId, personId: admin.rows[0]!.person_id };
}

async function storeLetter(
  tx: Tx,
  tenantId: string,
  personId: string | null,
  letter: Letter,
): Promise<string> {
  const sha256 = createHash('sha256').update(letter.bytes).digest('hex');
  const row = await tx.query<{ id: string }>(
    `INSERT INTO file (tenant_id, kind, s3_key, mime, bytes, sha256, uploaded_by, content, name)
     VALUES ($1, 'document', 'db:consent/' || gen_random_uuid(), $2, $3, $4, $5, $6, 'AI consent letter')
     RETURNING id`,
    [tenantId, letter.mime, letter.bytes.length, sha256, personId, letter.bytes],
  );
  return row.rows[0]!.id;
}

/** The consent as stored now: the new letter, or the last one marked withdrawn. */
function nextConsent(
  args: ConsentArgs,
  before: unknown,
  loginId: string,
  fileId: string | null,
): AiConsent {
  if (!args.withdraw) {
    return aiConsentSchema.parse({
      status: 'granted',
      signedOn: args.signedOn,
      fileId,
      wordingVersion: args.wording,
      recordedByLoginId: loginId,
      ...(args.features ? { features: args.features } : {}),
    });
  }
  const last = aiConsentSchema.safeParse(before);
  if (!last.success) throw new Error('this company has no AI consent to withdraw');
  return { ...last.data, status: 'withdrawn', recordedByLoginId: loginId };
}

export async function recordConsent(
  owner: Pool,
  args: ConsentArgs,
  letter: Letter | null,
): Promise<AiConsent> {
  const tx = await owner.connect();
  try {
    await tx.query('BEGIN');
    const { tenantId, loginId, personId } = await companyAndAdmin(tx, args.slug, args.by);
    const old = await tx.query<{ value: unknown }>(
      "SELECT value FROM setting WHERE tenant_id = $1 AND key = 'ai.consent'",
      [tenantId],
    );
    const before = old.rows[0]?.value ?? null;
    const fileId = letter ? await storeLetter(tx, tenantId, personId, letter) : null;
    const after = nextConsent(args, before, loginId, fileId);
    await tx.query(
      `INSERT INTO setting (tenant_id, key, value) VALUES ($1, 'ai.consent', $2)
       ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [tenantId, JSON.stringify(after)],
    );
    const action = args.withdraw ? 'ai.consent.withdraw' : 'ai.consent.record';
    await audit.record(tx, { tenantId, loginId, action, entity: 'setting', before, after });
    await tx.query('COMMIT');
    return after;
  } catch (error) {
    await tx.query('ROLLBACK');
    throw error;
  } finally {
    tx.release();
  }
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const args = parseConsentArgs(argv);
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error(`${USAGE}\nneeds MIGRATION_DATABASE_URL (the owner login)`);
  assertLocalUrl(url, args.allowRemote);
  assertWriteAllowed(args, process.env);
  const letter = args.letter ? await readLetter(args.letter) : null;
  const owner = createPool(url);
  try {
    const saved = await recordConsent(owner, args, letter);
    const scope = saved.features ? saved.features.join(', ') : 'every AI feature';
    console.log(
      `ai consent for ${args.slug}: ${saved.status} (${scope}), signed ${saved.signedOn}`,
    );
  } finally {
    await owner.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch(failed('ai:consent'));
}
