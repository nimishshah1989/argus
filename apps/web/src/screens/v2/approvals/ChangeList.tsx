import { useTranslation } from 'react-i18next';
import type { ApprovalChange } from '@uptimo/shared';
import { formatDateTime } from '../../../components/format.js';
import { describeFailure } from '../../../data/index.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { useDecide, type Decision } from './data.js';

const TONE = {
  waiting: { tone: 'decide', icon: 'more' },
  approved: { tone: 'gain', icon: 'check' },
  refused: { tone: 'neutral', icon: 'close' },
  withdrawn: { tone: 'neutral', icon: 'close' },
} as const;

/** Who made it and when, or who decided it and when. */
function Line({ change }: { change: ApprovalChange }) {
  const { t } = useTranslation();
  return (
    <p className="v2-sub">
      {change.decidedBy && change.decidedAt
        ? t('approvals.item.decided', {
            status: t(`approvals.status.${change.status}`),
            name: change.decidedBy.name,
            when: formatDateTime(change.decidedAt),
          })
        : t('approvals.item.by', {
            name: change.madeBy.name,
            when: formatDateTime(change.madeAt),
          })}
    </p>
  );
}

/** Approve and Refuse for an approver, Withdraw for its maker. */
function Actions({ change, what }: { change: ApprovalChange; what: string }) {
  const { t } = useTranslation();
  const decide = useDecide();
  const pending = decide.isPending;
  const act = (how: Decision) => decide.mutate({ id: change.id, how });
  const button = (how: Decision, primary: boolean) => (
    <button
      key={how}
      type="button"
      className={primary ? 'v2-btn v2-btn-primary' : 'v2-btn v2-btn-ghost'}
      disabled={pending}
      aria-label={t(`approvals.${how}One`, { change: what })}
      onClick={() => act(how)}
    >
      {t(`approvals.${how}`)}
    </button>
  );
  const buttons = [
    ...(change.canApprove ? [button('approve', true), button('refuse', false)] : []),
    ...(change.canWithdraw ? [button('withdraw', false)] : []),
  ];
  if (buttons.length === 0) return null;
  return (
    <>
      {decide.isError ? (
        <p role="alert" className="v2-seg v2-seg-loss">
          {t('approvals.saveFailed', { message: describeFailure(decide.error) })}
        </p>
      ) : null}
      <div className="v2-row v2-gap-6">{buttons}</div>
    </>
  );
}

/** One change: what it is, who made it and when, its state, and what the reader may do with it. */
function ChangeRow({ change }: { change: ApprovalChange }) {
  const { t } = useTranslation();
  const what = `${t(`approvals.kind.${change.kind}`)}: ${change.subject}`;
  const tone = TONE[change.status];
  return (
    <li className="v2-card v2-stack v2-gap-6 approvals-change">
      <div className="v2-row v2-gap-6">
        <strong>{what}</strong>
        <KeyPill text={t(`approvals.status.${change.status}`)} tone={tone.tone} icon={tone.icon} />
      </div>
      <p>{change.detail}</p>
      <Line change={change} />
      {change.problem ? (
        <p role="status" className="v2-seg v2-seg-risk">
          {t('approvals.item.problem', { problem: change.problem })}
        </p>
      ) : null}
      <Actions change={change} what={what} />
    </li>
  );
}

export function ChangeList({ changes }: { changes: readonly ApprovalChange[] }) {
  return (
    <ul className="v2-stack v2-gap-8 approvals-list">
      {changes.map((change) => (
        <ChangeRow key={change.id} change={change} />
      ))}
    </ul>
  );
}
