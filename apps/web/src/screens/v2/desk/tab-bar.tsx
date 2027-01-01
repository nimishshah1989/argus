/* eslint-disable i18next/no-literal-string -- routes, ids and icon names only; every visible word goes through t() */
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getMe, getState, listTickets, type TicketListQuery } from '../../../api.js';
import { holdsAny } from '../../../data/index.js';
import { mayOpenDesk } from '../../../roles.js';
import { Icon, type IconName } from '../../../ui/v2/icons.js';
import { breakdownCount } from '../../desk/openLists.js';
import { mayOpen } from './model.js';
import { mineQuery } from './team-model.js';
import { DESK_CHAT_PATH, useChatUnread } from './chat-tab.js';
import { useSignCount } from './requests/data.js';
import './phone-app.css';

/**
 * The places of the phone app's maintenance login, in its order (Bhaven's review row 73). `report` and `live` are no
 * longer tabs (ADR 0460: they are buttons in the Desk's head row); the Live board still passes `live` as its key.
 */
export type DeskTab = 'open' | 'mine' | 'pm' | 'team' | 'chat' | 'actions' | 'report' | 'live';

const TABS: readonly { key: DeskTab; to: string; icon: IconName }[] = [
  { key: 'open', to: '/desk', icon: 'list' },
  { key: 'mine', to: '/desk/mine', icon: 'wrench' },
  { key: 'pm', to: '/desk/pm', icon: 'clock' },
  { key: 'team', to: '/desk/team', icon: 'people' },
  { key: 'chat', to: DESK_CHAT_PATH, icon: 'inbox' },
  // The Actions board (ADR 0350): for its own right or Analytics.
  { key: 'actions', to: '/desk/actions', icon: 'decision' },
];

const MINE_POLL_MS = 15_000;

/** My jobs in progress or waiting, as the Mine screen lists them: the Mine tab's badge. */
function useMineCount(enabled: boolean, me: Parameters<typeof mineQuery>[0]): number | undefined {
  const query = { ...mineQuery(me), status: ['working', 'waiting'] } satisfies TicketListQuery;
  return useQuery({
    queryKey: ['desk-mine-count', query],
    queryFn: () => listTickets({ ...query, limit: 200 }),
    enabled,
    staleTime: MINE_POLL_MS,
    refetchInterval: MINE_POLL_MS,
  }).data?.items.filter((ticket) => ticket.raisedChannel !== 'pm').length;
}

/**
 * The phone app's bottom tabs (Open with its breakdown count, Mine with my jobs, PM, Team, Chat with its unread
 * messages, Actions), drawn on every
 * Desk page and the Live board. A phone pins them to the bottom of the screen; a wide screen shows them above the
 * page. A tab the login may not open (Mine for the plant head) is left out; a login that may not open the Desk sees
 * none (the board's own frame).
 */
export function DeskTabBar({ current }: { current: DeskTab }): ReactNode {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const state = useQuery({ queryKey: ['state'], queryFn: getState });
  const desk = me !== undefined && mayOpenDesk(me.role);
  const mine = useMineCount(desk, me);
  const chat = useChatUnread(desk);
  const mayBoard = me !== undefined && holdsAny(me.role, ['actions.board', `analytics.view`]);
  const toSign = useSignCount(desk && mayBoard && me?.shared !== true);
  if (!desk || !me) return null;
  const counts: Partial<Record<DeskTab, number | undefined>> = {
    open: state.data ? breakdownCount(state.data.open) : undefined,
    mine,
    chat,
    // Leave (and later travel and expenses) waiting for this person's signature.
    actions: toSign,
  };
  const shown = TABS.filter(({ key }) =>
    key === 'actions'
      ? mayBoard
      : (key !== 'open' && key !== 'mine' && key !== 'pm' && key !== 'team') ||
        mayOpen(key, me.role),
  );
  return (
    <nav className="v2-desk-tabbar" aria-label={t('deskApp.tabs')}>
      {shown.map(({ key, to, icon }) => {
        const label = t(`deskApp.tab.${key}`);
        const count = counts[key];
        return (
          <Link
            key={key}
            to={to}
            aria-current={key === current ? 'page' : undefined}
            aria-label={count ? t('deskApp.tab.count', { label, count }) : label}
          >
            <span className="v2-desk-tabicon">
              <Icon name={icon} size={22} />
              {count ? <span className="v2-desk-tabbadge">{count}</span> : null}
            </span>
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
