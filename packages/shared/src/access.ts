import { z } from 'zod';
import { LOGIN_ROLES } from './people.js';

/**
 * Contracts for the access map (ADR 0130): the plant's admin decides which role holds which capability. A role is
 * one of the seven built-in ones (`system`, addressed by its key, never removed, resettable) or one the plant made
 * (`base` is the built-in role it works like). Capability keys are the product's own list; the server refuses a key
 * it does not know.
 */

const name = z.string().trim().min(1).max(60);
const capabilities = z.array(z.string().min(1).max(60)).max(200);

export const accessRoleCreateSchema = z
  .object({
    name,
    base: z.enum(LOGIN_ROLES),
    /** Left out, the new role starts with what its base holds at this plant now. */
    capabilities: capabilities.optional(),
  })
  .strict();
export type AccessRoleCreate = z.infer<typeof accessRoleCreateSchema>;

export const accessRolePatchSchema = z
  .object({ name, capabilities })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
export type AccessRolePatch = z.infer<typeof accessRolePatchSchema>;

export const accessRoleSchema = z
  .object({
    /** How the role is addressed: the built-in role's name, or the plant-made role's own key. */
    key: z.string(),
    /** The row id of a plant-made role (what a login points at); null on a built-in one. */
    id: z.string().uuid().nullable(),
    /** The plant's name for a role it made; null on a built-in one, whose name the app translates from `key`. */
    name: z.string().nullable(),
    base: z.enum(LOGIN_ROLES),
    system: z.boolean(),
    /** A built-in role the plant has changed; "Reset to default" clears it. */
    changed: z.boolean(),
    capabilities: z.array(z.string()),
    /** Logins that are on, holding this role. */
    logins: z.number().int().min(0),
  })
  .strict();
export type AccessRole = z.infer<typeof accessRoleSchema>;

export const accessMapSchema = z
  .object({
    modules: z.array(
      z
        .object({
          id: z.string(),
          capabilities: z.array(
            z.object({ key: z.string(), level: z.enum(['view', 'edit']) }).strict(),
          ),
        })
        .strict(),
    ),
    roles: z.array(accessRoleSchema),
    /** What can never be taken from the admin role. */
    adminFloor: z.array(z.string()),
  })
  .strict();
export type AccessMap = z.infer<typeof accessMapSchema>;

export const accessChangesQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const accessChangeSchema = z
  .object({
    id: z.string(),
    at: z.string().datetime({ offset: true }),
    action: z.enum([
      'access_role.create',
      'access_role.update',
      'access_role.reset',
      'access_role.delete',
    ]),
    roleKey: z.string(),
    roleName: z.string().nullable(),
    /** Who made the change: the name behind the login, null when the login is gone. */
    by: z.string().nullable(),
    granted: z.array(z.string()),
    removed: z.array(z.string()),
    renamedFrom: z.string().nullable(),
  })
  .strict();
export type AccessChange = z.infer<typeof accessChangeSchema>;

/** The header an admin sends to look at the app as another role, read-only: that role's key. */
export const VIEW_AS_HEADER = 'x-view-as-role';

/** Reply schema of each access-map route, spread into `REPLY_SCHEMAS`. */
export const ACCESS_REPLIES = {
  'GET /api/v1/access': accessMapSchema,
  'GET /api/v1/access/changes': z
    .object({ items: z.array(accessChangeSchema), nextCursor: z.string().nullable() })
    .strict(),
  'POST /api/v1/access/roles': accessRoleSchema,
  'PUT /api/v1/access/roles/:key': accessRoleSchema,
  'POST /api/v1/access/roles/:key/reset': accessRoleSchema,
  'DELETE /api/v1/access/roles/:key': z.object({ ok: z.literal(true) }).strict(),
} as const;
