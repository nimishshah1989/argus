/* eslint-disable i18next/no-literal-string -- icon names and ids only; every visible word goes through t() */
import { useTranslation } from 'react-i18next';
import type { DashboardItem } from '@uptimo/shared';
import type { MessageKey } from '@uptimo/shared/i18n';
import { GRID_COLUMNS } from '@uptimo/domain/widgets';
import { DashCard, DashGrid, type DashCell } from '../../../ui/v2/dash-grid.js';
import { Icon } from '../../../ui/v2/icons.js';
import type { Translate } from '../figures/read.js';
import { cardOf, type Sources } from './card.js';
import { CardBodyView } from './CardBody.js';
import { readingOrder } from './layout.js';
import type { Board } from './use-board.js';

/** The two buttons a card has while the dashboard is being changed: its settings and its removal. */
function CardTools({ at, name, board }: { at: number; name: string; board: Board }) {
  const { t } = useTranslation();
  return (
    <>
      <button
        type="button"
        className="v2-icon-btn"
        aria-label={t('dsh.card.settings', { card: name })}
        onClick={() => board.setPanel({ type: 'card', at })}
      >
        <Icon name="more" size={16} />
      </button>
      <button
        type="button"
        className="v2-icon-btn"
        aria-label={t('dsh.card.remove', { card: name })}
        onClick={() => board.remove(at)}
      >
        <Icon name="close" size={16} />
      </button>
    </>
  );
}

/**
 * The cards of one dashboard on the grid, in reading order. A card whose widget the catalogue no longer has is not
 * drawn. While the dashboard is being changed each card can be moved, resized, set up and removed.
 */
export function Cards({
  items,
  sources,
  board,
}: {
  items: readonly DashboardItem[];
  sources: Sources;
  board: Board;
}) {
  const { t } = useTranslation();
  const words: Translate = (key, values) => t(key as MessageKey, { ...values });
  const editing = board.draft !== null;
  const drawn = readingOrder(items).flatMap((at) => {
    const item = items[at]!;
    const card = cardOf(item, sources, words);
    return card ? [{ at, item, card }] : [];
  });
  const cells: DashCell[] = drawn.map(({ at, item, card }) => ({
    id: String(at),
    x: item.x,
    y: item.y,
    w: item.w,
    h: item.h,
    label: card.title,
  }));
  return (
    <DashGrid
      cells={cells}
      columns={GRID_COLUMNS}
      editing={editing}
      words={{
        move: (card) => t('dsh.card.move', { card }),
        resize: (card) => t('dsh.card.resize', { card }),
        keys: t('dsh.card.keys'),
      }}
      onMove={(id, to) => board.move(Number(id), to)}
      onResize={(id, size) => board.resize(Number(id), size)}
      onGesture={board.gesture}
    >
      {(cell) => {
        const { at, item, card } = drawn.find((each) => String(each.at) === cell.id)!;
        return (
          <DashCard
            title={card.title}
            sub={card.question}
            kind={item.shape}
            door={card.home ? { ...card.home, text: t('dsh.openPage') } : null}
            tools={editing ? <CardTools at={at} name={card.title} board={board} /> : undefined}
          >
            <CardBodyView body={card.body} />
          </DashCard>
        );
      }}
    </DashGrid>
  );
}
