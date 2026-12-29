import type { PoolClient } from 'pg';
import type { ListName } from '@uptimo/shared';
import { fieldProblem, type Refusal } from '../../kernel/index.js';
import { LIST_RESOURCES } from './settings-lists.js';
import { RESOURCES, type Resource } from './settings-resources.js';
import { create, edit, storeOf, type Ctx } from './settings-routes.js';

type Values = Record<string, unknown>;

/**
 * One settings list as another module writes it (company setup loads a file of machines): the same schema,
 * rule checks, audit line and reply as the screen's own POST and PUT, so a row loaded from a file is exactly
 * a row typed into the form.
 */
export interface SettingsWriter {
  list(tx: PoolClient): Promise<Values[]>;
  create(tx: PoolClient, ctx: Ctx, body: Values): Promise<Refusal>;
  update(tx: PoolClient, ctx: Ctx, target: { id: string; patch: Values }): Promise<Refusal>;
}

export type SettingsPath =
  | 'machines'
  | 'segments'
  | 'groups'
  | 'shifts'
  | 'settings/pm-plans'
  | 'settings/pm-types'
  | 'settings/glossary'
  | 'settings/registers'
  | 'settings/service-types'
  | `settings/lists/${ListName}`;

export function settingsWriter(path: SettingsPath): SettingsWriter {
  const resource = [...RESOURCES, ...LIST_RESOURCES].find((r) => r.path === path);
  if (!resource?.create) throw new Error(`settingsWriter: ${path} is not a list a file can load`);
  return resourceWriter(resource);
}

/** The same writer for a settings list another module owns (the duty roster), handed over as its resource. */
export function resourceWriter(resource: Resource): SettingsWriter {
  if (!resource.create)
    throw new Error(`resourceWriter: ${resource.path} is not a list a file can load`);
  const { create: createSchema, patch: patchSchema } = resource;
  return {
    list: async (tx) => (await storeOf(resource).all(tx, {})).map(resource.reply),
    create: async (tx, ctx, body) => {
      const parsed = createSchema.safeParse(body);
      return parsed.success ? create(tx, ctx, resource, parsed.data) : fieldProblem(parsed.error);
    },
    update: async (tx, ctx, { id, patch }) => {
      const parsed = patchSchema.safeParse(patch);
      return parsed.success
        ? edit(tx, ctx, resource, { id, patch: parsed.data })
        : fieldProblem(parsed.error);
    },
  };
}
