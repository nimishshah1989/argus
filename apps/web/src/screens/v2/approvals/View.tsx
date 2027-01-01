import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { APPROVAL_KINDS, APPROVER, type ApprovalKind, type ApprovalsReply } from '@uptimo/shared';
import { getMe } from '../../../api.js';
import { describeFailure, holdsAny } from '../../../data/index.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ScreenStates } from '../../../ui/v2/screen-states.js';
import { ChangeList } from './ChangeList.js';
import { useApprovals, useSwitches } from './data.js';
import { RequestSettings } from './RequestSettings.js';
import './approvals.css';

/** The six approvals already built into the work, listed with no switch (S87). */
const BUILT_IN = ['handback', 'pmDate', 'pmReport', 'manpower', 'words', 'support'] as const;

function who(kind: ApprovalKind): string {
  return kind === 'access' ? 'approvals.who.access' : `approvals.who.${APPROVER[kind]}`;
}

/** "Access" cannot be turned on while the plant has one admin (nobody could approve); once on, it can be turned off. */
const lockedOff = (data: ApprovalsReply, kind: ApprovalKind): boolean =>
  kind === 'access' && data.oneAdmin && !data.on.includes('access');

function SwitchRow(props: {
  kind: ApprovalKind;
  on: boolean;
  disabled: boolean;
  locked: boolean;
  onFlip: () => void;
}) {
  const { t } = useTranslation();
  const { kind } = props;
  return (
    <tr>
      <td>
        {t(`approvals.kind.${kind}`)}
        {props.locked ? (
          <span className="v2-sub approvals-note">{t('approvals.oneAdmin')}</span>
        ) : null}
      </td>
      <td className="v2-sub">{t(`approvals.why.${kind}`)}</td>
      <td>
        <span className="v2-pill v2-pill-neutral">{t(who(kind))}</span>
      </td>
      <td>
        <button
          type="button"
          role="switch"
          className="v2-switch"
          aria-checked={props.on}
          disabled={props.disabled}
          aria-label={t('approvals.switch', { change: t(`approvals.kind.${kind}`) })}
          onClick={props.onFlip}
        >
          <span aria-hidden className="v2-switch-track" />
        </button>
      </td>
    </tr>
  );
}

function Switches({ data }: { data: ApprovalsReply }) {
  const { t } = useTranslation();
  const save = useSwitches();
  const on = save.isPending && save.variables ? save.variables : data.on;
  const flip = (kind: ApprovalKind) =>
    save.mutate(
      on.includes(kind)
        ? on.filter((k) => k !== kind)
        : APPROVAL_KINDS.filter((k) => k === kind || on.includes(k)),
    );
  return (
    <Panel
      title={t('approvals.on.title')}
      sub={data.canSwitch ? undefined : t('approvals.readOnly')}
    >
      <table className="v2-table approvals-table">
        <thead>
          <tr>
            <th scope="col">{t('approvals.col.change')}</th>
            <th scope="col">{t('approvals.col.why')}</th>
            <th scope="col">{t('approvals.col.who')}</th>
            <th scope="col">{t('approvals.col.on')}</th>
          </tr>
        </thead>
        <tbody>
          {APPROVAL_KINDS.map((kind) => (
            <SwitchRow
              key={kind}
              kind={kind}
              on={on.includes(kind)}
              disabled={!data.canSwitch || save.isPending || lockedOff(data, kind)}
              locked={lockedOff(data, kind)}
              onFlip={() => flip(kind)}
            />
          ))}
        </tbody>
      </table>
      <p className="v2-sub approvals-rule">{t('approvals.rule')}</p>
      {save.isError ? (
        <p role="alert" className="v2-seg v2-seg-loss">
          {t('approvals.saveFailed', { message: describeFailure(save.error) })}
        </p>
      ) : null}
    </Panel>
  );
}

function BuiltIn() {
  const { t } = useTranslation();
  return (
    <Panel title={t('approvals.builtIn.title')}>
      <table className="v2-table approvals-table">
        <tbody>
          {BUILT_IN.map((key) => (
            <tr key={key}>
              <td>{t(`approvals.builtIn.${key}`)}</td>
              <td className="v2-sub">{t(`approvals.builtIn.${key}.how`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function Changes({ data }: { data: ApprovalsReply }) {
  const { t } = useTranslation();
  const waiting = data.changes.filter((c) => c.status === 'waiting');
  const decided = data.changes.filter((c) => c.status !== 'waiting');
  return (
    <>
      <Panel title={t('approvals.waiting.title')}>
        {waiting.length ? (
          <ChangeList changes={waiting} />
        ) : (
          <p className="v2-sub">{t('approvals.waiting.none')}</p>
        )}
      </Panel>
      {decided.length ? (
        <Panel title={t('approvals.recent.title')}>
          <ChangeList changes={decided} />
        </Panel>
      ) : null}
    </>
  );
}

/** Settings › Approvals (S87, ADR 0349): five switches, all off at start; what waits; the built-in approvals. */
export function ApprovalsView() {
  const query = useApprovals();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const editsLists = role !== undefined && holdsAny(role, ['settings.lists']);
  const loaded = query.data
    ? { state: 'ready' as const, model: query.data, retry: () => void query.refetch() }
    : query.isError
      ? { state: 'error' as const, retry: () => void query.refetch() }
      : { state: 'loading' as const, retry: () => void query.refetch() };
  return (
    <div className="v2-stack v2-gap-12 approvals-page">
      <ScreenStates loaded={loaded}>
        {(data: ApprovalsReply) => (
          <>
            <Switches data={data} />
            <Changes data={data} />
            <RequestSettings allowed={editsLists} />
          </>
        )}
      </ScreenStates>
      <BuiltIn />
    </div>
  );
}
