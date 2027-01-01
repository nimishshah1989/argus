/* eslint-disable i18next/no-literal-string -- decision values sent to the server; every visible word goes through t() */
import { Fragment, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { describeFailure } from '../../../../data/index.js';
import { Button, tierClass } from '../../../../ui/v2/button.js';
import { Field } from '../../../../ui/v2/form-sheet.js';
import { KeyPill, type PillTone } from '../../../../ui/v2/key-pill.js';
import type { IconName } from '../../../../ui/v2/icons.js';
import { Icon } from '../../../../ui/v2/icons.js';
import { AppLink } from '../../../../ui/v2/ref-link.js';
import type { RequestKindKey, RequestRow, RequestSource, RequestStatus } from './kinds.js';

/** Each kind's mark, so a long list reads at a glance: leave a clock (time off), a travel claim its rupees. */
export const KIND_ICON: Record<RequestKindKey, IconName> = {
  leave: 'clock',
  travel: 'rupee',
  expense: 'rupee',
};

const LOOK: Record<RequestStatus, { tone: PillTone; icon: IconName }> = {
  draft: { tone: 'neutral', icon: 'more' },
  waiting: { tone: 'decide', icon: 'more' },
  approved: { tone: 'gain', icon: 'check' },
  refused: { tone: 'neutral', icon: 'close' },
  cancelled: { tone: 'neutral', icon: 'close' },
};

type Run = (work: () => Promise<unknown>) => void;

/** A button's full name for a screen reader ("Approve Casual leave of Shaurya N"); the eye reads the short word. */
function Named({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <span className="v2-sr">{label}</span>
      <span aria-hidden="true">{children}</span>
    </>
  );
}

/** Approve, or Refuse with a short reason the person reads ("Navya S refused: short of hands that week"). */
function SignButtons(p: {
  row: RequestRow;
  sign: NonNullable<RequestSource['sign']>;
  busy: boolean;
  run: Run;
}) {
  const { t } = useTranslation();
  const { row, sign, busy, run } = p;
  const [reason, setReason] = useState<string | null>(null);
  if (reason !== null)
    return (
      <div className="v2-stack v2-gap-6 requests-refuse">
        <Field
          field={{ name: 'why', label: t('requests.refuseWhy'), required: true, maxLength: 200 }}
          value={reason}
          onChange={setReason}
        />
        <div className="v2-row v2-gap-6 requests-actions">
          <Button tier="ghost" disabled={busy} onClick={() => setReason(null)}>
            {t('requests.goBack')}
          </Button>
          <Button
            primary
            disabled={busy || reason.trim() === ''}
            onClick={() => run(() => sign(row.id, 'refused', reason.trim()))}
          >
            {t('leave.refuse')}
          </Button>
        </div>
      </div>
    );
  return (
    <>
      <Button primary disabled={busy} onClick={() => run(() => sign(row.id, 'approved'))}>
        <Named label={t('requests.approveOne', { title: row.title, name: row.personName })}>
          {t('leave.approve')}
        </Named>
      </Button>
      <Button tier="ghost" disabled={busy} onClick={() => setReason('')}>
        <Named label={t('requests.refuseOne', { title: row.title, name: row.personName })}>
          {t('leave.refuse')}
        </Named>
      </Button>
    </>
  );
}

/** Approve and Refuse for a signer, Take back for the person or whoever asked for them, Open for a kind's own page. */
function RowActions({
  row,
  source,
  onDone,
}: {
  row: RequestRow;
  source: RequestSource | undefined;
  onDone?: (note: string) => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const run: Run = (work) => {
    setBusy(true);
    setFailed(null);
    work()
      .then((note) => (typeof note === 'string' ? onDone?.(note) : undefined))
      .catch((error: unknown) => setFailed(describeFailure(error)))
      .finally(() => setBusy(false));
  };
  const sign = source?.sign;
  const cancel = source?.cancel;
  const buttons: ReactNode[] = [];
  if (row.canSign && sign)
    buttons.push(<SignButtons key="s" row={row} sign={sign} busy={busy} run={run} />);
  if (row.canCancel && cancel)
    buttons.push(
      <Button key="c" tier="ghost" disabled={busy} onClick={() => run(() => cancel(row.id))}>
        <Named label={t('requests.cancelOne', { title: row.title })}>{t('leave.cancel')}</Named>
      </Button>,
    );
  if (row.openTo)
    buttons.push(
      <AppLink key="o" className={tierClass('secondary')} href={row.openTo}>
        <Named label={t('requests.openOne', { title: row.title })}>
          {t('requests.openButton')}
        </Named>
      </AppLink>,
    );
  if (buttons.length === 0) return null;
  return (
    <>
      {failed ? (
        <p role="alert" className="v2-seg v2-seg-loss">
          {t('leave.saveFailed', { message: failed })}
        </p>
      ) : null}
      <div className="v2-row v2-gap-6 requests-actions">{buttons}</div>
    </>
  );
}

/**
 * One request, whatever its kind, as one row (1 Jan polish: each was a tall card of four loose lines): the kind's mark,
 * what it is and its facts, then the reason, trail and who it waits for in one quiet line; its state and buttons at the
 * row's right end. A phone puts the buttons under the words.
 */
function Row(p: {
  row: RequestRow;
  source: RequestSource | undefined;
  showName: boolean;
  onDone?: (note: string) => void;
}) {
  const { t } = useTranslation();
  const { row } = p;
  const look = LOOK[row.status];
  const quiet = [
    row.note ? t('requests.note', { note: row.note }) : null,
    row.trail,
    row.waitingOn ? t('requests.waitingFor', { who: row.waitingOn }) : null,
  ].filter(Boolean);
  return (
    <li className="requests-row" data-kind={row.kind} data-status={row.status}>
      <span className="requests-kind" aria-hidden="true">
        <Icon name={KIND_ICON[row.kind]} size={18} />
      </span>
      <div className="requests-main">
        <p className="requests-row-title">
          <span>{p.showName ? `${row.personName} · ${row.title}` : row.title}</span>
          <KeyPill text={t(`requests.status.${row.status}`)} tone={look.tone} icon={look.icon} />
        </p>
        <p className="requests-facts">
          {row.detail.split(' · ').map((part, i) => (
            // Each fact stays whole on a phone, and the dot goes with the fact after it.
            <Fragment key={i}>
              {i > 0 ? ' ' : null}
              <span className="requests-fact">{i > 0 ? `· ${part}` : part}</span>
            </Fragment>
          ))}
        </p>
        {quiet.length ? <p className="v2-sub">{quiet.join(' · ')}</p> : null}
      </div>
      <div className="requests-side">
        <RowActions row={row} source={p.source} onDone={p.onDone} />
      </div>
    </li>
  );
}

/** A list of request rows of any kinds; `showName` marks rows that are not the reader's own. */
export function RequestList(p: {
  rows: RequestRow[];
  sources: readonly RequestSource[];
  showName: (row: RequestRow) => boolean;
  /** After Approve or Refuse: the line saying who has it now (the row itself moves away). */
  onDone?: (note: string) => void;
}): ReactNode {
  return (
    <ul className="requests-list">
      {p.rows.map((row) => (
        <Row
          key={`${row.kind}:${row.id}`}
          row={row}
          source={p.sources.find((s) => s.kind === row.kind)}
          showName={p.showName(row)}
          onDone={p.onDone}
        />
      ))}
    </ul>
  );
}
