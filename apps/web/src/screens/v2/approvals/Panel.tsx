import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Panel } from '../../../ui/v2/panel.js';
import { ChangeList } from './ChangeList.js';
import { useApprovals } from './data.js';
import './approvals.css';

/**
 * The changes waiting on the reader, in the Action Center (S87): the ones they may approve, then their own that wait
 * for someone else. Draws nothing when none wait, so a plant with every approval off never sees it.
 */
export function WaitingApprovals() {
  const { t } = useTranslation();
  const data = useApprovals().data;
  if (!data) return null;
  const mine = data.changes.filter((c) => c.status === 'waiting' && c.canApprove);
  const own = data.changes.filter((c) => c.status === 'waiting' && c.canWithdraw);
  if (mine.length + own.length === 0) return null;
  return (
    <Panel
      title={t('approvals.panel.title')}
      aside={
        data.canSwitch ? (
          <Link to="/settings/approvals">{t('approvals.panel.all')}</Link>
        ) : undefined
      }
    >
      <div className="v2-stack v2-gap-8">
        {mine.length ? <ChangeList changes={mine} /> : null}
        {own.length ? (
          <>
            <p className="v2-sub">{t('approvals.panel.mine')}</p>
            <ChangeList changes={own} />
          </>
        ) : null}
      </div>
    </Panel>
  );
}
