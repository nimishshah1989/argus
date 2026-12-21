import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Dashboard } from '@uptimo/shared';
import type { FiguresReply } from '@uptimo/shared/analytics';
import type { MessageKey } from '@uptimo/shared/i18n';
import { SOFT_LIMIT } from '@uptimo/domain/widgets';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import { Notice } from '../../../ui/v2/notice.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { EntityShell } from '../entity/EntityShell.js';
import { Bar } from './Bar.js';
import type { Sources } from './card.js';
import { Cards } from './Cards.js';
import { CardSettings } from './CardSettings.js';
import { Catalogue } from './Catalogue.js';
import { Manage } from './Manage.js';
import type { DashboardsModel } from './model.js';
import { useBoard, type Board, type DashboardActions } from './use-board.js';

export type DashboardsViewProps = {
  nav: NavItem[];
  model: DashboardsModel;
  /** The dashboard on screen; null for a login that has none. */
  shown: Dashboard | null;
  /** The engine's reply for a card's own years (`null`: the page's). */
  figuresFor: (years: string | null) => FiguresReply | undefined;
  actions: DashboardActions;
};

/** One card's settings as the drawer's content; nothing when the card is gone. */
function cardPanel(props: DashboardsViewProps, board: Board, at: number) {
  const item = board.draft?.items[at];
  if (!item) return null;
  const years = typeof item.scope.years === 'string' ? item.scope.years : null;
  // A span read only now (its first ask) offers the page's own choices while it loads: the same pages and tables.
  const reply = props.figuresFor(years) ?? props.figuresFor(null);
  return <CardSettings item={item} at={at} reply={reply} board={board} />;
}

/** The side panel open now, as the shell's drawer: the catalogue, one card's settings, or the dashboard's own. */
function drawerOf(
  props: DashboardsViewProps,
  board: Board,
  t: (key: MessageKey) => string,
): DrawerSpec | null {
  const { model, shown, actions } = props;
  const panel = board.panel;
  const open = (id: string, label: MessageKey, content: ReactNode): DrawerSpec | null =>
    content === null ? null : { id, label: t(label), onClose: () => board.setPanel(null), content };
  if (panel?.type === 'catalogue' && board.draft)
    return open(
      'dash-catalogue',
      'dsh.cat.title',
      <Catalogue role={model.reply.role} items={board.draft.items} onAdd={board.add} />,
    );
  if (panel?.type === 'card')
    return open('dash-card', 'dsh.set.title', cardPanel(props, board, panel.at));
  if (panel?.type === 'manage' && shown)
    return open(
      'dash-manage',
      'dsh.share',
      <Manage reply={model.reply} shown={shown} board={board} actions={actions} />,
    );
  return null;
}

/** What the page says above the cards: a save that failed or went through, cards left out, a crowded dashboard. */
function Notices({ shown, board }: { shown: Dashboard; board: Board }) {
  const { t } = useTranslation();
  const count = board.draft?.items.length ?? 0;
  return (
    <>
      {board.status === 'failed' ? <Notice tone="loss" title={t('dsh.failed')} /> : null}
      {board.status === 'saved' && !board.draft ? (
        <p className="v2-sub" role="status">
          {board.said}
        </p>
      ) : null}
      {!board.draft && shown.omitted > 0 ? (
        <Notice tone="neutral" title={t('dsh.omitted', { count: shown.omitted })} />
      ) : null}
      {count > SOFT_LIMIT ? <Notice tone="risk" title={t('dsh.limit', { n: count })} /> : null}
    </>
  );
}

/**
 * The dashboard screen (ADR 0120, ADR 0122): the cards a person chose, each one an existing figure, finding or
 * live-board number that opens the page explaining it. "Change cards" turns the same page into its own editor.
 */
export function DashboardsView(props: DashboardsViewProps) {
  const { t } = useTranslation();
  const { nav, model, shown, actions } = props;
  const board = useBoard(shown, actions);
  const sources: Sources = {
    figures: props.figuresFor,
    insights: model.insights,
    board: model.board,
  };
  const items = board.draft?.items ?? shown?.items ?? [];
  return (
    <EntityShell nav={nav} title={t('dsh.title')} drawer={drawerOf(props, board, (key) => t(key))}>
      {shown ? (
        <>
          <Bar reply={model.reply} shown={shown} board={board} actions={actions} />
          <Notices shown={shown} board={board} />
          {items.length === 0 ? (
            <Notice tone="neutral" title={t('dsh.empty.title')}>
              {t('dsh.empty.text')}
            </Notice>
          ) : (
            <Cards items={items} sources={sources} board={board} />
          )}
        </>
      ) : (
        <Notice tone="neutral" title={t('dsh.none.title')}>
          {t('dsh.none.text')}
        </Notice>
      )}
    </EntityShell>
  );
}
