import {
  dashboardSchema,
  dashboardsReplySchema,
  roleDashboardsReplySchema,
  type Dashboard,
  type DashboardCreate,
  type DashboardItem,
  type DashboardUpdate,
  type DashboardsReply,
  type RoleDashboardsReply,
} from '@uptimo/shared';
import { http } from './data/index.js';

const PATH = '/api/v1/dashboards';
const send = (path: string, method: string, body?: unknown) =>
  http(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const one = (id: string) => `${PATH}/${encodeURIComponent(id)}`;

/** `GET /dashboards`: every dashboard the login may open, each already cut to the cards its role may see. */
export const dashboardsQuery = {
  queryKey: ['dashboards'] as const,
  queryFn: async (): Promise<DashboardsReply> => dashboardsReplySchema.parse(await http(PATH)),
};

/** A new dashboard of the person signed in. */
export const createDashboard = async (body: DashboardCreate): Promise<Dashboard> =>
  dashboardSchema.parse(await send(PATH, 'POST', body));

/** Its name, its cards, whether it opens first, or the roles it is shared with. */
export const saveDashboard = async (id: string, body: DashboardUpdate): Promise<Dashboard> =>
  dashboardSchema.parse(await send(one(id), 'PUT', body));

export const deleteDashboard = (id: string): Promise<unknown> => send(one(id), 'DELETE');

/** Puts the role's own cards back on a dashboard of the person's. */
export const resetDashboard = async (id: string): Promise<Dashboard> =>
  dashboardSchema.parse(await send(`${one(id)}/reset`, 'POST', {}));

/** Admin: each role's dashboard, every card included. */
export const roleDashboardsQuery = {
  queryKey: ['dashboards', 'roles'] as const,
  queryFn: async (): Promise<RoleDashboardsReply> =>
    roleDashboardsReplySchema.parse(await http(`${PATH}/roles`)),
};

/** Admin: the cards every login of a role opens to, in this plant. */
export const saveRoleDashboard = async (role: string, items: DashboardItem[]): Promise<Dashboard> =>
  dashboardSchema.parse(await send(`${PATH}/roles/${encodeURIComponent(role)}`, 'PUT', { items }));

/** Admin: back to the dashboard the product ships for the role. */
export const resetRoleDashboard = async (role: string): Promise<Dashboard> =>
  dashboardSchema.parse(await send(`${PATH}/roles/${encodeURIComponent(role)}`, 'DELETE'));
