import { useQuery } from '@tanstack/react-query';
import {
  actionCenterBoardSchema,
  type ActionCenterBoardReply,
  type NudgeAckBody,
} from '@uptimo/shared';
import { defineResource, http } from './data/index.js';

/** The Action Center's reads and writes (44c's routes); `api.ts` re-exports every one. */

/** The screen's read model (44c's routes): every current nudge with its status, counts and risk rows. */
const actionCenter = defineResource<ActionCenterBoardReply>({
  key: 'analytics-action-center',
  path: '/api/v1/analytics/action-center',
});
/** One nudge's write and reopen; both answer the whole fresh board. */
const actionCenterNudge = defineResource<ActionCenterBoardReply>({
  key: 'analytics-action-center',
  // `:id` is the resource helper's placeholder; the server's own parameter name is `key`.
  path: '/api/v1/analytics/action-center/nudges/:id',
});

/** `GET /analytics/action-center`: the Action Center board, as of the plant's today by default. */
export const actionCenterBoardQuery = {
  queryKey: ['analytics-action-center', 'one', null],
  queryFn: () => actionCenter.one(),
} as const;
export const useActionCenterBoard = () => useQuery(actionCenterBoardQuery);

/** `PUT /analytics/action-center/nudges/:key`: acknowledge, snooze or resolve; the fresh board answers. */
export const writeNudge = async (
  key: string,
  body: NudgeAckBody,
): Promise<ActionCenterBoardReply> =>
  actionCenterBoardSchema.parse(await actionCenterNudge.update<unknown>(key, body));

/** `DELETE /analytics/action-center/nudges/:key`: reopen one nudge; the fresh board answers. */
export const reopenNudge = async (key: string): Promise<ActionCenterBoardReply> =>
  actionCenterBoardSchema.parse(
    await http(`/api/v1/analytics/action-center/nudges/${encodeURIComponent(key)}`, {
      method: 'DELETE',
    }),
  );
