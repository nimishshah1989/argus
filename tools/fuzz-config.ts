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

/** A dictionary: a name and the SQL that lists its values for one company (`$1` is the tenant id). */
export interface Source {
  name: string;
  sql: string;
}

/** Path ids: the operations whose path matches `path` take each named parameter from its dictionary. */
export interface PathBinding {
  path: string;
  params: Readonly<Record<string, string>>;
}

const rows = (table: string, column = 'id', where = 'true') =>
  `SELECT ${column}::text AS v FROM ${table} WHERE tenant_id = $1 AND ${where} ORDER BY 1 LIMIT 40`;

export const SOURCES: readonly Source[] = [
  { name: 'ticket', sql: rows('ticket') },
  { name: 'machine', sql: rows('machine') },
  { name: 'person', sql: rows('person') },
  { name: 'login', sql: rows('login', 'id', "username <> 'admin'") },
  { name: 'spare', sql: rows('spare') },
  { name: 'spare_issue', sql: rows('spare_issue') },
  { name: 'pm_occurrence', sql: rows('pm_occurrence') },
  { name: 'pm_plan', sql: rows('pm_plan') },
  { name: 'emergency', sql: rows('emergency') },
  { name: 'dashboard', sql: rows('dashboard') },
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
  { name: 'position', sql: rows('position') },
  { name: 'plan_snapshot', sql: rows('plan_snapshot') },
  { name: 'import_batch', sql: rows('import_batch') },
  { name: 'machine_move', sql: rows('machine_move') },
  { name: 'list_item', sql: rows('list_item') },
  { name: 'list_name', sql: rows('list_item', 'DISTINCT list') },
  { name: 'access_role', sql: rows('access_role', 'key') },
  { name: 'setting_key', sql: rows('setting', 'key') },
];

/** Schemathesis applies the first `[[operations]]` entry that matches, so a longer path comes first. */
export const PATH_BINDINGS: readonly PathBinding[] = [
  {
    path: '^/api/v1/tickets/\\{id\\}/photos/\\{photoId\\}$',
    params: { id: 'ticket', photoId: 'file' },
  },
  { path: '^/api/v1/tickets/\\{id\\}', params: { id: 'ticket' } },
  {
    path: '^/api/v1/machines/\\{id\\}/files/\\{fileId\\}',
    params: { id: 'machine', fileId: 'file' },
  },
  {
    path: '^/api/v1/machines/\\{id\\}/moves/\\{moveId\\}$',
    params: { id: 'machine', moveId: 'machine_move' },
  },
  { path: '^/api/v1/machines/\\{id\\}', params: { id: 'machine' } },
  { path: '^/api/v1/(people|planner/people)/\\{id\\}', params: { id: 'person' } },
  { path: '^/api/v1/logins/\\{id\\}$', params: { id: 'login' } },
  { path: '^/api/v1/spares/\\{id\\}', params: { id: 'spare' } },
  { path: '^/api/v1/spare-lines/\\{id\\}', params: { id: 'spare_issue' } },
  { path: '^/api/v1/pm/occurrences/\\{id\\}', params: { id: 'pm_occurrence' } },
  { path: '^/api/v1/settings/pm-plans/\\{id\\}$', params: { id: 'pm_plan' } },
  { path: '^/api/v1/emergencies/\\{id\\}', params: { id: 'emergency' } },
  { path: '^/api/v1/dashboards/\\{id\\}', params: { id: 'dashboard' } },
  {
    path: '^/api/v1/conversation/threads/\\{id\\}/messages/\\{messageId\\}$',
    params: { id: 'thread', messageId: 'message' },
  },
  {
    path: '^/api/v1/conversation/threads/\\{id\\}/files/\\{fileId\\}$',
    params: { id: 'thread', fileId: 'file' },
  },
  {
    path: '^/api/v1/conversation/threads/\\{id\\}/members/\\{personId\\}$',
    params: { id: 'thread', personId: 'person' },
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
  { path: '^/api/v1/planner/positions/\\{id\\}$', params: { id: 'position' } },
  { path: '^/api/v1/planner/plans/\\{id\\}', params: { id: 'plan_snapshot' } },
  {
    path: '^/api/v1/(setup/batches|spares/stock/batches)/\\{id\\}',
    params: { id: 'import_batch' },
  },
  { path: '^/api/v1/settings/lists/[a-z_]+/\\{id\\}$', params: { id: 'list_item' } },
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
  startByPersonId: 'person',
  notifyPersonId: 'person',
  actingPersonId: 'person',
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
  const bind = (dictionary: string) =>
    `{ dictionary = ${str(dictionary)}, probability = ${REAL_SHARE} }`;
  const body = Object.entries(BODY_BINDINGS).filter(([, d]) => has(d));
  if (body.length > 0) {
    lines.push('[parameters]');
    for (const [field, dictionary] of body)
      lines.push(`${str(`body.${field}`)} = ${bind(dictionary)}`);
    lines.push('');
  }
  for (const b of PATH_BINDINGS) {
    const params = Object.entries(b.params).filter(([, d]) => has(d));
    if (params.length === 0) continue;
    const bound = params.map(([param, d]) => `${str(`path.${param}`)} = ${bind(d)}`).join(', ');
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
  const [out, slug = 'demo'] = argv;
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!out || !url)
    throw new Error('Usage: MIGRATION_DATABASE_URL=... pnpm fuzz:config <out.toml> [company]');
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
      values[source.name] = (await client.query<{ v: string }>(source.sql, [tenantId])).rows.map(
        (r) => r.v,
      );
    writeFileSync(out, fuzzConfig(values));
  } finally {
    await client.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main();
}
