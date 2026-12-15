import { z } from 'zod';
import { LOGIN_ROLES } from './people.js';
import { DASHBOARD_SHARE_ROLES, dashboardItemsSchema } from './work-model.js';

/**
 * The dashboards routes (ADR 0120, ADR 0121): what a person may send to save a dashboard, and what the server
 * answers. The cards themselves are `dashboardItemSchema` of the work model; which cards exist and who may see each
 * is the catalogue's business (`@uptimo/domain/widgets`), applied by the server on every read and every write.
 */

const role = z.enum(LOGIN_ROLES);
const name = z
  .string()
  .trim()
  .min(1, 'Give the dashboard a name')
  .max(80, 'Use 80 characters or fewer');
const sharedWith = z
  .array(z.enum(DASHBOARD_SHARE_ROLES))
  .max(DASHBOARD_SHARE_ROLES.length)
  .refine((roles) => new Set(roles).size === roles.length, 'Name each role once');

/** The most dashboards one person may keep. */
export const DASHBOARDS_PER_PERSON = 12;

/** `POST /dashboards`: a new dashboard of the person signed in. */
export const dashboardCreateSchema = z
  .object({
    name,
    items: dashboardItemsSchema,
    isDefault: z.boolean().optional(),
  })
  .strict();
export type DashboardCreate = z.infer<typeof dashboardCreateSchema>;

/** `PUT /dashboards/:id`: any of its name, its cards, whether it opens first, and the roles it is shared with. */
export const dashboardUpdateSchema = z
  .object({
    name: name.optional(),
    items: dashboardItemsSchema.optional(),
    isDefault: z.boolean().optional(),
    sharedWith: sharedWith.optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'Send something to change');
export type DashboardUpdate = z.infer<typeof dashboardUpdateSchema>;

/** `PUT /dashboards/roles/:role`: the cards every login of that role opens to, in this plant. */
export const roleDashboardSchema = z.object({ items: dashboardItemsSchema }).strict();

/**
 * One dashboard as its reader gets it. `items` holds only the cards the reader's role may see; `omitted` counts the
 * ones left out. `owner` says whose it is from the reader's side: `me` (theirs to change), `role` (their role's
 * default, read-only unless they set role defaults) or `shared` (someone else's, read-only). A role default that no
 * admin has saved is served from code: `id` is null and `source` is `code`.
 */
export const dashboardSchema = z
  .object({
    id: z.string().uuid().nullable(),
    name: z.string(),
    owner: z.enum(['me', 'role', 'shared']),
    ownerRole: role.nullable(),
    ownerName: z.string().nullable(),
    items: dashboardItemsSchema,
    omitted: z.number().int().min(0),
    isDefault: z.boolean(),
    sharedWith: z.array(role),
    editable: z.boolean(),
    source: z.enum(['saved', 'code']),
    updatedAt: z.string().nullable(),
  })
  .strict();
export type Dashboard = z.infer<typeof dashboardSchema>;

/**
 * `GET /dashboards`: everything the login may open. `mine` are the person's own; `roleDefault` is what the role opens
 * to, or null for a role that has no dashboard; `shared` are other people's dashboards shared with the reader's role.
 */
export const dashboardsReplySchema = z
  .object({
    role,
    canSetRoles: z.boolean(),
    mine: z.array(dashboardSchema),
    roleDefault: dashboardSchema.nullable(),
    shared: z.array(dashboardSchema),
  })
  .strict();
export type DashboardsReply = z.infer<typeof dashboardsReplySchema>;

/** `GET /dashboards/roles`: each role's default as the admin sees it, every card included. */
export const roleDashboardsReplySchema = z.object({ roles: z.array(dashboardSchema) }).strict();
export type RoleDashboardsReply = z.infer<typeof roleDashboardsReplySchema>;

const P = '/api/v1/dashboards';

/** Reply schema of each dashboards route, spread into `REPLY_SCHEMAS`; the delete of a dashboard answers `ok` there. */
export const DASHBOARD_REPLIES = {
  [`GET ${P}`]: dashboardsReplySchema,
  [`POST ${P}`]: dashboardSchema,
  [`PUT ${P}/:id`]: dashboardSchema,
  [`POST ${P}/:id/reset`]: dashboardSchema,
  [`GET ${P}/roles`]: roleDashboardsReplySchema,
  [`PUT ${P}/roles/:role`]: dashboardSchema,
  [`DELETE ${P}/roles/:role`]: dashboardSchema,
} as const;
