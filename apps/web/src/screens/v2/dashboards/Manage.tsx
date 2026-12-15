import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Dashboard, DashboardsReply } from '@uptimo/shared';
import type { MessageKey } from '@uptimo/shared/i18n';
import { DASHBOARD_ROLES } from '@uptimo/domain/widgets';
import { Button } from '../../../ui/v2/button.js';
import { TickRow } from '../../../ui/v2/tick-row.js';
import type { Board, DashboardActions } from './use-board.js';

const roleName = (role: string): MessageKey => `dsh.role.${role}` as MessageKey;

/** Who may read a dashboard of the person's: a tick per role, saved at once. Read-only for them, cut to their role. */
function Share({
  shown,
  board,
  actions,
}: {
  shown: Dashboard;
  board: Board;
  actions: DashboardActions;
}) {
  const { t } = useTranslation();
  const toggle = (role: Dashboard['sharedWith'][number], on: boolean) => {
    const next = on
      ? [...shown.sharedWith, role]
      : shown.sharedWith.filter((each) => each !== role);
    void board.send(() => actions.save(shown.id!, { sharedWith: next }), t('dsh.saved'), true);
  };
  return (
    <section>
      <h3 className="v2-h2">{t('dsh.share.title')}</h3>
      <p className="v2-sub">{t('dsh.share.text')}</p>
      {DASHBOARD_ROLES.map((role) => (
        <TickRow
          key={role}
          label={t(roleName(role))}
          checked={shown.sharedWith.includes(role)}
          disabled={board.status === 'busy'}
          onChange={(on) => toggle(role, on)}
        />
      ))}
    </section>
  );
}

/** Admin only: make the dashboard on screen the one a role opens to, or put the product's own back. */
function RoleStandard({
  shown,
  board,
  actions,
}: {
  shown: Dashboard;
  board: Board;
  actions: DashboardActions;
}) {
  const { t } = useTranslation();
  const [role, setRole] = useState<string>(DASHBOARD_ROLES[0] ?? 'supervisor');
  const who = t(roleName(role));
  return (
    <section>
      <h3 className="v2-h2">{t('dsh.roleSet')}</h3>
      <p className="v2-sub">{t('dsh.roleSet.text')}</p>
      <label className="v2-dash-field">
        {t('dsh.pick')}
        <select value={role} onChange={(event) => setRole(event.target.value)}>
          {DASHBOARD_ROLES.map((each) => (
            <option key={each} value={each}>
              {t(roleName(each))}
            </option>
          ))}
        </select>
      </label>
      <Button
        disabled={board.status === 'busy'}
        onClick={() =>
          void board.send(
            () => actions.saveRole(role, [...shown.items]).then(() => null),
            t('dsh.roleSet.done', { role: who }),
          )
        }
      >
        {t('dsh.roleSet.do', { role: who })}
      </Button>
      <Button
        disabled={board.status === 'busy'}
        onClick={() =>
          void board.send(() => actions.resetRole(role).then(() => null), t('dsh.saved'))
        }
      >
        {t('dsh.roleReset', { role: who })}
      </Button>
    </section>
  );
}

/** What can be done to a dashboard of the person's own: open it first, put the standard cards back, delete it. */
function Own({
  shown,
  board,
  actions,
}: {
  shown: Dashboard;
  board: Board;
  actions: DashboardActions;
}) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const busy = board.status === 'busy';
  const id = shown.id!;
  return (
    <section>
      <h3 className="v2-h2">{shown.name}</h3>
      <Button
        disabled={busy || shown.isDefault}
        onClick={() => void board.send(() => actions.save(id, { isDefault: true }), t('dsh.saved'))}
      >
        {t(shown.isDefault ? 'dsh.isFirst' : 'dsh.first')}
      </Button>
      <Button
        disabled={busy}
        onClick={() => void board.send(() => actions.reset(id), t('dsh.saved'))}
      >
        {t('dsh.reset')}
      </Button>
      {asking ? (
        <>
          <p className="v2-sub">{t('dsh.deleteAsk')}</p>
          <Button
            primary
            disabled={busy}
            onClick={() =>
              void board.send(() => actions.remove(id).then(() => null), t('dsh.saved'))
            }
          >
            {t('dsh.deleteYes')}
          </Button>
          <Button onClick={() => setAsking(false)}>{t('dsh.cancel')}</Button>
        </>
      ) : (
        <Button disabled={busy} onClick={() => setAsking(true)}>
          {t('dsh.delete')}
        </Button>
      )}
    </section>
  );
}

/** The dashboard's own drawer: sharing and housekeeping for one of the person's, and the role standards for an admin. */
export function Manage({
  reply,
  shown,
  board,
  actions,
}: {
  reply: DashboardsReply;
  shown: Dashboard;
  board: Board;
  actions: DashboardActions;
}) {
  const mine = shown.owner === 'me' && shown.id !== null;
  return (
    <div className="v2-dash-form">
      {mine ? <Share shown={shown} board={board} actions={actions} /> : null}
      {mine ? <Own shown={shown} board={board} actions={actions} /> : null}
      {reply.canSetRoles ? <RoleStandard shown={shown} board={board} actions={actions} /> : null}
    </div>
  );
}
