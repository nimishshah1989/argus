/* eslint-disable i18next/no-literal-string -- prop values and routes only; every visible word goes through t() */
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import type { ApprovalsReply } from '@uptimo/shared';
import { getMe } from '../../../../api.js';
import { describeFailure, holdsAny } from '../../../../data/index.js';
import { Notice } from '../../../../ui/v2/notice.js';
import { ScreenStates, type Loaded } from '../../../../ui/v2/screen-states.js';
import { useApprovals, useDecide } from '../../approvals/data.js';
import { DeskFrame } from '../Frame.js';
import { ActionsBoardView, type BoardActs } from './Board.js';
import { useDeskActions, useGive, useMachineCodes, usePeopleNames } from './data.js';
import { WAITING_PATH, type RequestSource } from '../requests/kinds.js';
import { useRequestSources } from '../requests/sources.js';
import { boardOf, type ActionCard, type ActionsBoard } from './model.js';

/** The rights that open the board (ADR 0350): its own, or Analytics, which always reached these items. */
export const ACTIONS_RIGHTS = ['actions.board', `analytics.view`] as const;
export const DESK_ACTIONS_PATH = '/desk/actions';

/** The changes the reader may approve, as the board's first column. */
function approvalCards(
  reply: ApprovalsReply | undefined,
  sentBy: (name: string) => string,
): ActionCard[] {
  return (reply?.changes ?? [])
    .filter((change) => change.status === 'waiting' && change.canApprove)
    .map((change) => ({
      id: `approval:${change.id}`,
      column: 'waiting',
      chips: [],
      title: change.subject,
      hours: null,
      owner: '',
      line: [change.detail, sentBy(change.madeBy.name)].filter(Boolean).join(' · '),
      machine: null,
      write: { kind: 'approval', id: change.id },
    }));
}

/** Leave, travel and expenses waiting for the reader's signature (ADR 0430): each opens My requests. */
function requestCards(
  sources: readonly RequestSource[],
  next: (step: string) => string,
): ActionCard[] {
  return sources.flatMap((source) =>
    source.toSign.map((row) => ({
      id: `request:${row.kind}:${row.id}`,
      column: 'waiting' as const,
      chips: [],
      title: `${row.personName} · ${row.title}`,
      hours: null,
      owner: '',
      line: [row.detail, row.waitingOn ? next(row.waitingOn) : null].filter(Boolean).join(' · '),
      machine: null,
      write: { kind: 'open' as const, to: row.openTo ?? WAITING_PATH },
    })),
  );
}

function useActs(): BoardActs {
  const give = useGive();
  const decide = useDecide();
  const people = usePeopleNames();
  const pending = give.isPending ? give.variables : null;
  const failedGive = give.isError && give.variables ? give.variables : null;
  const failedDecide = decide.isError && decide.variables ? decide.variables : null;
  const failed = failedGive
    ? { id: cardId(failedGive.write), message: describeFailure(give.error) }
    : failedDecide
      ? { id: `approval:${failedDecide.id}`, message: describeFailure(decide.error) }
      : null;
  return {
    people,
    saving: pending
      ? cardId(pending.write)
      : decide.isPending && decide.variables
        ? `approval:${decide.variables.id}`
        : null,
    failed,
    onGive: (card, body) => give.mutate({ write: card.write, body }),
    onApprove: (card) => {
      if (card.write.kind === 'approval') decide.mutate({ id: card.write.id, how: 'approve' });
    },
  };
}

const cardId = (write: ActionCard['write']): string =>
  write.kind === 'approval'
    ? `approval:${write.id}`
    : write.kind === 'open'
      ? `open:${write.to}`
      : `${write.kind}:${write.key}`;

/** `/desk/actions`: the Actions board inside the Desk's frame. A login without the right goes back to the Desk. */
export function DeskActionsPage(): ReactNode {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const allowed = me !== undefined && holdsAny(me.role, ACTIONS_RIGHTS);
  const read = useDeskActions(allowed);
  const approvals = useApprovals(allowed).data;
  const requests = useRequestSources();
  const codeOf = useMachineCodes();
  const acts = useActs();
  if (me !== undefined && !allowed) return <Navigate to="/desk" replace />;
  const model: ActionsBoard | undefined = read.data
    ? boardOf({ reply: read.data, codeOf, me: me?.name ?? '' }, [
        ...approvalCards(approvals, (name) => t('deskActions.sentBy', { name })),
        ...requestCards(requests, (who) => t('requests.waitingFor', { who })),
      ])
    : undefined;
  const retry = () => void read.refetch();
  const loaded: Loaded<ActionsBoard> = read.isError
    ? { state: 'error', retry }
    : model
      ? { state: 'ready', model, retry }
      : { state: 'loading', retry };
  return (
    <DeskFrame title={t('deskActions.title')} current="actions">
      {/* Leave that could not be read must not look like nothing waiting. */}
      {requests.some((s) => s.failed) ? <Notice tone="loss" title={t('requests.failed')} /> : null}
      <ScreenStates loaded={loaded}>
        {(board) => <ActionsBoardView board={board} acts={acts} />}
      </ScreenStates>
    </DeskFrame>
  );
}
