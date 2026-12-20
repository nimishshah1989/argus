import { useTranslation } from 'react-i18next';
import { useAnalyticsInsights } from '../../../api.js';
import { Panel } from '../../../ui/v2/panel.js';
import { useScreenModel } from '../data.js';
import { insightInbox } from '../insights/inbox.js';
import { Inbox, Tickets } from './InboxCard.js';
import { TeamLoad } from './SideCards.js';

/**
 * What Bhaven's review (19 Dec) moved off Today, drawn where it went from the same Today model, so nothing is lost and
 * nothing is counted twice: "What needs you now" into the Action Center (row 13), Team load into Team Focus (row 16),
 * and the tickets past their clock to Park for later (row 15). Each draws nothing until the model is there.
 */

function useToday() {
  const loaded = useScreenModel('dashboard', {});
  return loaded.state === 'ready' ? loaded.model : undefined;
}

/** "What needs you now", every status, with the server's insight items, in the Action Center. */
export function TodayInbox() {
  const { t } = useTranslation();
  const model = useToday();
  const insights = useAnalyticsInsights().data;
  if (!model) return null;
  const extra = insights ? insightInbox(insights.inbox) : [];
  return <Inbox items={model.inbox} extra={extra} title={t('review.moved.inbox')} />;
}

/** Who carries the month's open actions, on Team Focus itself. */
export function TodayTeamLoad() {
  const model = useToday();
  return model?.teamLoad ? <TeamLoad load={model.teamLoad} home /> : null;
}

/** The desk's tickets past their clock, parked for later. */
export function ParkedTickets() {
  const { t } = useTranslation();
  const model = useToday();
  if (!model) return null;
  return (
    <Panel title={t('review.park.item.overdue')} sub={t('review.park.item.overdue.sub')}>
      <Tickets needs={model.needs} headed={false} />
    </Panel>
  );
}
