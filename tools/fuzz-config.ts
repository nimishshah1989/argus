/**
 * `pnpm fuzz:config <out.toml>` writes a Schemathesis config whose path ids and body ids are real rows of a
 * local company (the demo company by default), so most generated calls reach a route's work instead of a 404.
 * Each binding keeps a share of generated values, so the unknown-id answers are still fuzzed.
 *
 * Reads with MIGRATION_DATABASE_URL (the owner, past row-level security) and refuses anything but a local
 * database: fuzzing writes to what it touches. Never point it at a customer's server.
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { assertLocalUrl } from '../apps/server/src/seed/legacy-load.js';
import { LOGIN_ROLES } from '../packages/shared/src/people.js';
import { LIST_NAMES } from '../packages/shared/src/config.js';

/** A dictionary: a name and the SQL that lists its values for one company (`$1` is the tenant id). */
export interface Source {
  name: string;
  sql: string;
  /** The SQL also reads `$2`, the username the fuzzer signs in with. */
  byLogin?: true;
}

/** Path ids: the operations whose path matches `path` take each named parameter from its dictionary. */
export interface PathBinding {
  path: string;
  params: Readonly<Record<string, string>>;
  /** Body fields these operations take from a dictionary instead of the shared body bindings. */
  body?: Readonly<Record<string, string>>;
}

const rows = (table: string, column = 'id', where = 'true') =>
  `SELECT ${column}::text AS v FROM ${table} WHERE tenant_id = $1 AND ${where} ORDER BY 1 LIMIT 40`;

/**
 * Two ids that only work together (a message and its thread): one row, its columns `a` and `b` as two dictionaries
 * of one value each, so a call never pairs a message with another thread's id.
 */
const pair = (name: string, sql: string, byLogin?: true): Source[] =>
  (['a', 'b'] as const).map((col) => ({
    name: `${name}_${col}`,
    sql: `SELECT ${col}::text AS v FROM (${sql} LIMIT 1) pick`,
    ...(byLogin && { byLogin }),
  }));

export const SOURCES: readonly Source[] = [
  // The fuzzer's own person: a command may name only the person who acts (kernel/acting.ts).
  {
    name: 'self',
    sql: 'SELECT person_id::text AS v FROM login WHERE tenant_id = $1 AND username = $2 AND person_id IS NOT NULL',
    byLogin: true,
  },
  ...pair(
    'own_message',
    `SELECT m.thread_id AS a, m.id AS b FROM message m JOIN login l ON l.tenant_id = m.tenant_id
       AND l.person_id = m.author_person_id
     WHERE m.tenant_id = $1 AND l.username = $2 AND m.deleted_at IS NULL ORDER BY m.seq DESC`,
    true,
  ),
  ...pair(
    'thread_file',
    `SELECT m.thread_id AS a, f.id AS b FROM file f JOIN message m ON m.id = f.message_id
     WHERE f.tenant_id = $1 AND f.removed_at IS NULL ORDER BY f.id`,
  ),
  ...pair(
    'thread_member',
    'SELECT thread_id AS a, person_id AS b FROM thread_member WHERE tenant_id = $1 ORDER BY id',
  ),
  ...pair(
    'machine_file',
    `SELECT machine_id AS a, id AS b FROM file
     WHERE tenant_id = $1 AND machine_id IS NOT NULL AND removed_at IS NULL ORDER BY id`,
  ),
  { name: 'ticket', sql: rows('ticket') },
  { name: 'machine', sql: rows('machine') },
  // People a ticket can be handed to: on, signed up and not erased.
  { name: 'person', sql: rows('person', 'id', 'active AND NOT pending AND erasure_hash IS NULL') },
  // A ticket command answers 409 on a ticket in the wrong state, so each command draws from tickets it can act on.
  { name: 'ticket_open', sql: rows('ticket', 'id', "status = 'open'") },
  { name: 'ticket_working', sql: rows('ticket', 'id', "status = 'working'") },
  { name: 'ticket_waiting', sql: rows('ticket', 'id', "status = 'waiting'") },
  { name: 'ticket_live', sql: rows('ticket', 'id', "status IN ('working', 'waiting')") },
  { name: 'ticket_active', sql: rows('ticket', 'id', "status IN ('open', 'working', 'waiting')") },
  { name: 'ticket_closed', sql: rows('ticket', 'id', "status = 'closed'") },
  {
    name: 'ticket_no_report',
    sql: rows('ticket', 'id', "status = 'closed' AND close_kind = 'no_report'"),
  },
  {
    name: 'ticket_support',
    sql: rows('ticket', 'id', "kind = 'support' AND status IN ('open', 'working', 'waiting')"),
  },
  {
    name: 'ticket_machine_down',
    sql: rows(
      'ticket',
      'id',
      "kind = 'stopped' AND status IN ('working', 'waiting') AND (machine_running_at IS NULL OR machine_stopped_at IS NOT NULL)",
    ),
  },
  {
    name: 'ticket_machine_running',
    sql: rows(
      'ticket',
      'id',
      "status IN ('open', 'working', 'waiting') AND machine_running_at IS NOT NULL AND machine_stopped_at IS NULL",
    ),
  },
  {
    name: 'ticket_cancelled',
    sql: rows('ticket', 'id', "status = 'cancelled' AND cancelled_at > now() - interval '6 days'"),
  },
  ...LIST_NAMES.map((list) => ({
    name: `list_item_${list}`,
    sql: rows('list_item', 'id', `list = '${list}'`),
  })),
  { name: 'login', sql: rows('login', 'id', "username <> 'admin'") },
  { name: 'spare', sql: rows('spare') },
  { name: 'spare_issue', sql: rows('spare_issue') },
  { name: 'pm_occurrence', sql: rows('pm_occurrence') },
  { name: 'pm_plan', sql: rows('pm_plan') },
  { name: 'pm_type', sql: rows('pm_type') },
  ...pair(
    'machine_pm_type',
    `SELECT machine_id AS a, pm_type_id AS b FROM pm_plan
     WHERE tenant_id = $1 AND pm_type_id IS NOT NULL ORDER BY id`,
  ),
  { name: 'emergency', sql: rows('emergency') },
  {
    name: 'dashboard',
    sql: `SELECT d.id::text AS v FROM dashboard d JOIN login l ON l.tenant_id = d.tenant_id
            AND l.person_id = d.owner_person_id
          WHERE d.tenant_id = $1 AND l.username = $2 ORDER BY 1 LIMIT 40`,
    byLogin: true,
  },
  { name: 'thread', sql: rows('thread') },
  { name: 'message', sql: rows('message', 'id') },
  { name: 'file', sql: rows('file') },
  { name: 'document', sql: rows('document') },
  { name: 'document_question', sql: rows('document_question') },
  { name: 'machine_group', sql: rows('machine_group') },
  { name: 'segment', sql: rows('segment') },
  { name: 'shift', sql: rows('shift') },
  { name: 'escalation_rule', sql: rows('escalation_rule') },
  { name: 'roster_entry', sql: rows('roster_entry') },
  { name: 'glossary_term', sql: rows('glossary_term') },
  { name: 'asset_register', sql: rows('asset_register') },
  { name: 'service_type', sql: rows('service_type') },
  { name: 'position', sql: rows('position') },
  { name: 'plan_snapshot', sql: rows('plan_snapshot') },
  { name: 'import_batch', sql: rows('import_batch') },
  { name: 'machine_move', sql: rows('machine_move') },
  { name: 'list_item', sql: rows('list_item') },
  { name: 'list_name', sql: rows('list_item', 'DISTINCT list') },
  // Built-in roles have a row only once changed, so they are listed by name as well.
  {
    name: 'access_role',
    sql: `SELECT key AS v FROM access_role WHERE tenant_id = $1 UNION SELECT unnest(ARRAY[${LOGIN_ROLES.map((r) => `'${r}'`).join(', ')}]) ORDER BY 1`,
  },
  { name: 'setting_key', sql: rows('setting', 'key') },
];

/** Which tickets each command can act on (packages/domain/src/state/commands): commands joined by `|`. */
const TICKET_STATES: Readonly<Record<string, string>> = {
  start: 'ticket_open',
  'pause|close': 'ticket_working',
  resume: 'ticket_waiting',
  'join|leave': 'ticket_live',
  'machine-running': 'ticket_machine_down',
  'machine-stopped': 'ticket_machine_running',
  'upgrade-kind': 'ticket_support',
  'assign|cancel|update|transfer|lockout-confirm|acknowledge|acknowledge-escalation':
    'ticket_active',
  report: 'ticket_no_report',
  'correct|handback': 'ticket_closed',
  restore: 'ticket_cancelled',
};

/** Schemathesis applies the first `[[operations]]` entry that matches, so a longer path comes first. */
export const PATH_BINDINGS: readonly PathBinding[] = [
  {
    path: '^/api/v1/tickets/\\{id\\}/photos/\\{photoId\\}$',
    params: { id: 'ticket', photoId: 'file' },
  },
  ...Object.entries(TICKET_STATES).map(([commands, dictionary]) => ({
    path: `^/api/v1/tickets/\\{id\\}/(${commands})$`,
    params: { id: dictionary },
    body: { personId: 'self' },
  })),
  { path: '^/api/v1/tickets/\\{id\\}', params: { id: 'ticket' }, body: { personId: 'self' } },
  {
    path: '^/api/v1/machines/\\{id\\}/files/\\{fileId\\}',
    params: { id: 'machine_file_a', fileId: 'machine_file_b' },
  },
  {
    path: '^/api/v1/machines/\\{id\\}/moves/\\{moveId\\}$',
    params: { id: 'machine', moveId: 'machine_move' },
  },
  {
    path: '^/api/v1/machines/\\{id\\}/pm-types/\\{typeId\\}$',
    params: { id: 'machine_pm_type_a', typeId: 'machine_pm_type_b' },
  },
  { path: '^/api/v1/machines/\\{id\\}', params: { id: 'machine' } },
  { path: '^/api/v1/(people|planner/people)/\\{id\\}', params: { id: 'person' } },
  { path: '^/api/v1/logins/\\{id\\}$', params: { id: 'login' } },
  { path: '^/api/v1/spares/\\{id\\}', params: { id: 'spare' } },
  { path: '^/api/v1/spare-lines/\\{id\\}', params: { id: 'spare_issue' } },
  { path: '^/api/v1/pm/occurrences/\\{id\\}', params: { id: 'pm_occurrence' } },
  { path: '^/api/v1/settings/pm-plans/\\{id\\}$', params: { id: 'pm_plan' } },
  { path: '^/api/v1/pm/setup/\\{typeId\\}$', params: { typeId: 'pm_type' } },
  { path: '^/api/v1/settings/pm-types/\\{id\\}$', params: { id: 'pm_type' } },
  { path: '^/api/v1/emergencies/\\{id\\}', params: { id: 'emergency' } },
  { path: '^/api/v1/dashboards/\\{id\\}', params: { id: 'dashboard' } },
  {
    path: '^/api/v1/conversation/threads/\\{id\\}/messages/\\{messageId\\}$',
    params: { id: 'own_message_a', messageId: 'own_message_b' },
  },
  {
    path: '^/api/v1/conversation/threads/\\{id\\}/files/\\{fileId\\}$',
    params: { id: 'thread_file_a', fileId: 'thread_file_b' },
  },
  {
    path: '^/api/v1/conversation/threads/\\{id\\}/members/\\{personId\\}$',
    params: { id: 'thread_member_a', personId: 'thread_member_b' },
  },
  { path: '^/api/v1/conversation/threads/\\{id\\}', params: { id: 'thread' } },
  { path: '^/api/v1/conversation/work/ticket/\\{workId\\}$', params: { workId: 'ticket' } },
  { path: '^/api/v1/conversation/work/machine/\\{workId\\}$', params: { workId: 'machine' } },
  { path: '^/api/v1/conversation/direct/\\{personId\\}$', params: { personId: 'person' } },
  { path: '^/api/v1/files/\\{id\\}', params: { id: 'file' } },
  { path: '^/api/v1/manuals/\\{id\\}$', params: { id: 'document' } },
  { path: '^/api/v1/manual-questions/\\{id\\}', params: { id: 'document_question' } },
  { path: '^/api/v1/groups/\\{id\\}$', params: { id: 'machine_group' } },
  { path: '^/api/v1/segments/\\{id\\}$', params: { id: 'segment' } },
  { path: '^/api/v1/shifts/\\{id\\}$', params: { id: 'shift' } },
  { path: '^/api/v1/escalation-rules/\\{id\\}$', params: { id: 'escalation_rule' } },
  { path: '^/api/v1/roster/\\{id\\}$', params: { id: 'roster_entry' } },
  { path: '^/api/v1/settings/glossary/\\{id\\}$', params: { id: 'glossary_term' } },
  { path: '^/api/v1/settings/registers/\\{id\\}$', params: { id: 'asset_register' } },
  { path: '^/api/v1/settings/service-types/\\{id\\}$', params: { id: 'service_type' } },
  { path: '^/api/v1/settings/services/lines/\\{id\\}$', params: { id: 'asset_register' } },
  { path: '^/api/v1/planner/positions/\\{id\\}$', params: { id: 'position' } },
  { path: '^/api/v1/planner/plans/\\{id\\}', params: { id: 'plan_snapshot' } },
  {
    path: '^/api/v1/(setup/batches|spares/stock/batches)/\\{id\\}',
    params: { id: 'import_batch' },
  },
  ...LIST_NAMES.map((list) => ({
    path: `^/api/v1/settings/lists/${list}/\\{id\\}$`,
    params: { id: `list_item_${list}` },
  })),
  { path: '^/api/v1/translations/\\{id\\}$', params: { id: 'list_item' } },
  {
    path: '^/api/v1/lists/\\{list\\}/\\{(id|code)\\}$',
    params: { list: 'list_name', id: 'list_item' },
  },
  { path: '^/api/v1/lists/\\{list\\}$', params: { list: 'list_name' } },
  { path: '^/api/v1/access/roles/\\{key\\}', params: { key: 'access_role' } },
  { path: '^/api/v1/settings/\\{key\\}$', params: { key: 'setting_key' } },
];

/** Body fields that name a row, wherever an operation's body has them at its top level. */
export const BODY_BINDINGS: Readonly<Record<string, string>> = {
  machineId: 'machine',
  personId: 'person',
  toPersonId: 'person',
  leadPersonId: 'person',
  reportedByPersonId: 'person',
  startByPersonId: 'self',
  notifyPersonId: 'person',
  closedByPersonId: 'person',
  assignToPersonId: 'person',
  handoverPersonId: 'person',
  issuedByPersonId: 'person',
  respondedByPersonId: 'person',
  confirmedByPersonId: 'person',
  startedByPersonId: 'person',
  byPersonId: 'person',
  actingPersonId: 'self',
  ticketId: 'ticket',
  planId: 'pm_plan',
  pmPlanId: 'pm_plan',
  shiftId: 'shift',
  groupId: 'machine_group',
  segmentId: 'segment',
  intoSpareId: 'spare',
};

/** How often a bound value is a real row; the rest stay generated, so unknown ids are still tried. */
const REAL_SHARE = 0.8;
const SELF_SHARE = 0.95;

const str = (value: string) => JSON.stringify(value);

/** The TOML text: dictionaries with values, then the body bindings, then one entry per bound path. */
export function fuzzConfig(values: Readonly<Record<string, readonly string[]>>): string {
  const has = (name: string) => (values[name]?.length ?? 0) > 0;
  const lines: string[] = [
    '# Generated by `pnpm fuzz:config`. Real ids of a local company for Schemathesis.',
    '',
  ];
  for (const [name, list] of Object.entries(values)) {
    if (list.length === 0) continue;
    lines.push(`[dictionaries.${name}]`, `values = [${list.map(str).join(', ')}]`, '');
  }
  // Any other acting person is always a 403, so the fuzzer's own person is used nearly every time.
  const bind = (dictionary: string) =>
    `{ dictionary = ${str(dictionary)}, probability = ${dictionary === 'self' ? SELF_SHARE : REAL_SHARE} }`;
  const body = Object.entries(BODY_BINDINGS).filter(([, d]) => has(d));
  if (body.length > 0) {
    lines.push('[parameters]');
    for (const [field, dictionary] of body)
      lines.push(`${str(`body.${field}`)} = ${bind(dictionary)}`);
    lines.push('');
  }
  for (const b of PATH_BINDINGS) {
    const bound = [
      ...Object.entries(b.params).map(([param, d]) => [`path.${param}`, d] as const),
      ...Object.entries(b.body ?? {}).map(([field, d]) => [`body.${field}`, d] as const),
    ]
      .filter(([, d]) => has(d))
      .map(([key, d]) => `${str(key)} = ${bind(d)}`)
      .join(', ');
    if (bound === '') continue;
    lines.push(
      '[[operations]]',
      `include-path-regex = ${str(b.path)}`,
      `parameters = { ${bound} }`,
      '',
    );
  }
  return lines.join('\n');
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const [out, slug = 'demo', username = 'admin'] = argv;
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!out || !url)
    throw new Error(
      'Usage: MIGRATION_DATABASE_URL=... pnpm fuzz:config <out.toml> [company] [username]',
    );
  assertLocalUrl(url, false);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const tenant = await client.query<{ id: string }>('SELECT id FROM tenant WHERE slug = $1', [
      slug,
    ]);
    const tenantId = tenant.rows[0]?.id;
    if (!tenantId) throw new Error(`No company called ${slug}`);
    const values: Record<string, string[]> = {};
    for (const source of SOURCES)
      values[source.name] = (
        await client.query<{ v: string }>(
          source.sql,
          source.byLogin ? [tenantId, username] : [tenantId],
        )
      ).rows.map((r) => r.v);
    writeFileSync(out, fuzzConfig(values));
  } finally {
    await client.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main();
}
