import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { getDocumentProxy } from 'unpdf';
import { canManageManuals } from '@uptimo/domain';
import { readSheet, type PageText } from '@uptimo/domain/capacity';
import {
  machineModelBodySchema,
  modelKey,
  readSheetBodySchema,
  specFieldOf,
  type MachineModelBody,
  type ReadSheetReply,
  type SpecKey,
} from '@uptimo/shared/machine-specs';
import {
  contract,
  fieldProblem,
  NO_BODY,
  refuse,
  withTenant,
  type Refusal,
} from '../../kernel/index.js';
import { machineFileContent } from '../files/index.js';
import { personCode, personNames, requireAuth } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { actorOf, forbidden } from './actor.js';
import {
  machineModelByKey,
  modelReply,
  removeMachineModel,
  saveMachineModel,
  type KeptSpecs,
  type ModelRow,
} from './repo/machine-models.js';

const M = '/api/v1/machine-models/:key';
type Params = { key: string };
type Auth = NonNullable<Awaited<ReturnType<typeof requireAuth>>>;
type Sent = { status: number; body: unknown };

/** The most pages of a sheet read: a spec table sits in the first few pages of a catalogue. */
const MAX_PAGES = 30;
const NOT_FOUND: Refusal = refuse(404, 'not_found', 'Unknown model', 'key');

const keyOf = (request: FastifyRequest): string | null => {
  const key = (request.params as Params).key;
  return /^[A-Z0-9]{1,80}$/.test(key) ? key : null;
};

/** A value of the kind its spec takes: text for the spindle taper, a number for every other. */
function valueProblem(body: MachineModelBody): Refusal | null {
  for (const [key, spec] of Object.entries(body.specs) as [SpecKey, { value: unknown }][]) {
    if (spec.value === null) continue;
    const wantsText = specFieldOf(key).text === true;
    if (wantsText !== (typeof spec.value === 'string'))
      return refuse(
        422,
        'validation',
        wantsText ? 'Type the value as words' : 'Type a number',
        `specs.${key}.value`,
      );
  }
  return null;
}

/** Where a confirmed value came from, as the model row keeps it: a sheet's page, a web page, or nothing (typed). */
type SpecSource = NonNullable<MachineModelBody['specs'][SpecKey]>['source'];
function sourceOf(source: SpecSource) {
  if (source && 'url' in source)
    return { fileName: null, page: null, url: source.url, sourceKind: source.kind };
  return { fileName: source?.fileName ?? null, page: source?.page ?? null };
}

/** The specs the model keeps after this save: values sent replace, null clears, a key not sent stays as it was. */
function mergedSpecs(kept: KeptSpecs, body: MachineModelBody, personId: string | null): KeptSpecs {
  const out: KeptSpecs = { ...kept };
  const at = new Date().toISOString();
  for (const [key, spec] of Object.entries(body.specs) as [
    SpecKey,
    MachineModelBody['specs'][SpecKey],
  ][]) {
    if (!spec || spec.value === null) {
      delete out[key];
      continue;
    }
    const same = kept[key]?.value === spec.value;
    out[key] = same
      ? kept[key]!
      : { value: spec.value, by: personId, at, ...sourceOf(spec.source) };
  }
  return out;
}

async function named(tx: PoolClient, tenantId: string, row: ModelRow) {
  const names = await personNames(tx, tenantId);
  return modelReply(row, (id) => names.get(personCode(id)) ?? null);
}

async function save(
  tx: PoolClient,
  auth: Auth,
  key: string,
  body: MachineModelBody,
): Promise<Sent> {
  const before = await machineModelByKey(tx, key);
  const row = await saveMachineModel(tx, {
    tenantId: auth.tenantId,
    loginId: auth.loginId,
    key,
    name: body.name,
    make: body.make && body.make !== '' ? body.make : null,
    envelope: body.envelope,
    aliases: [...new Set(body.aliases.map(modelKey).filter((a) => a !== '' && a !== key))],
    specs: mergedSpecs(before?.specs ?? {}, body, auth.personId),
  });
  await audit.record(tx, {
    tenantId: auth.tenantId,
    loginId: auth.loginId,
    action: before ? 'machine_model.update' : 'machine_model.create',
    entity: 'machine_model',
    entityId: null,
    before: before ? { key, specs: before.specs } : {},
    after: { key, specs: row.specs },
  });
  return { status: 200, body: await named(tx, auth.tenantId, row) };
}

/** The text of each page with where it sits, or why there is none. */
async function pagesOf(bytes: Buffer): Promise<PageText[][] | 'notPdf'> {
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return 'notPdf';
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const pages: PageText[][] = [];
    for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n += 1) {
      const content = await (await pdf.getPage(n)).getTextContent();
      pages.push(
        content.items.flatMap((item) =>
          'str' in item && item.str.trim() !== ''
            ? [
                {
                  text: item.str,
                  x: item.transform[4] as number,
                  y: item.transform[5] as number,
                  width: item.width,
                },
              ]
            : [],
        ),
      );
    }
    return pages;
  } catch {
    return 'notPdf';
  }
}

async function read(
  tx: PoolClient,
  key: string,
  body: { machineId: string; fileId: string },
): Promise<Sent> {
  const file = await machineFileContent(tx, body.machineId, body.fileId);
  if (!file) return refuse(404, 'not_found', 'Unknown file', 'fileId');
  const model = await machineModelByKey(tx, key);
  const pages = await pagesOf(file.content);
  const reply: ReadSheetReply =
    pages === 'notPdf'
      ? { fileName: file.name, proposals: [], problem: 'notPdf' }
      : { fileName: file.name, ...readSheet(pages, model?.name ?? key, model?.aliases ?? []) };
  return { status: 200, body: reply };
}

/** Signs in, asks `manuals.manage` (whoever looks after machine documents keeps their specs), checks the key, runs the work. */
function guarded(
  pool: Pool,
  work: (tx: PoolClient, auth: Auth, key: string, request: FastifyRequest) => Promise<Sent>,
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const auth = await requireAuth(pool, request, reply);
    if (!auth) return;
    if (!canManageManuals(actorOf(auth))) return forbidden(reply);
    const key = keyOf(request);
    if (!key) return reply.code(NOT_FOUND.status).send(NOT_FOUND.body);
    const sent = await withTenant(pool, auth.tenantId, (tx) => work(tx, auth, key, request));
    return reply.code(sent.status).send(sent.body);
  };
}

/**
 * A machine model's maker specs (ADR 0280): save them (every value sent is one a person confirmed), remove a model,
 * and read a PDF kept on one of its machines for values to confirm. Reading saves nothing and sends nothing anywhere:
 * the PDF's own text is read on this server (ADR 0007 keeps scans and photos away from AI).
 */
export function registerMachineModelRoutes(app: FastifyInstance, pool: Pool): void {
  app.put(
    M,
    contract({ body: machineModelBodySchema }),
    guarded(pool, async (tx, auth, key, request) => {
      const parsed = machineModelBodySchema.safeParse(request.body);
      if (!parsed.success) return fieldProblem(parsed.error);
      if (modelKey(parsed.data.name) !== key)
        return refuse(422, 'validation', 'The name must spell this model', 'name');
      return valueProblem(parsed.data) ?? save(tx, auth, key, parsed.data);
    }),
  );
  app.delete(
    M,
    NO_BODY,
    guarded(pool, async (tx, auth, key) => {
      const row = await removeMachineModel(tx, key);
      if (!row) return NOT_FOUND;
      await audit.record(tx, {
        tenantId: auth.tenantId,
        loginId: auth.loginId,
        action: 'machine_model.remove',
        entity: 'machine_model',
        entityId: null,
        before: { key, specs: row.specs },
        after: {},
      });
      return { status: 200, body: { ok: true } };
    }),
  );
  app.post(
    `${M}/read`,
    contract({ body: readSheetBodySchema }),
    guarded(pool, async (tx, _auth, key, request) => {
      const parsed = readSheetBodySchema.safeParse(request.body);
      if (!parsed.success) return fieldProblem(parsed.error);
      return read(tx, key, parsed.data);
    }),
  );
}
