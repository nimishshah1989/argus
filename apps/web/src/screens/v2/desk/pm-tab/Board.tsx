/* eslint-disable i18next/no-literal-string -- routes and ids only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { EntityChip } from '../../../../ui/v2/entity-chip.js';
import { PHASE_TONE } from '../../pm-phase.js';
import { useDayWords } from '../../pm-dates/Table.js';
import type { PmDate } from '../../pm-dates/model.js';
import type { PmRow } from './model.js';
import {
  BOARD_COLUMNS,
  COLUMN_CAP,
  WINDOWS,
  type Board,
  type BoardCard,
  type BoardColumn,
  type BoardWindow,
} from './board-model.js';

/** The row's one button, from the page: it owns the commands and the date drawer. */
export type StepOf = (row: PmRow, quiet: boolean) => ReactNode;

/** Each column's colour, the PM phase it shows (waiting amber, agreed and working blue, done green). */
const COLUMN_TONE: Record<BoardColumn, string> = {
  waiting: PHASE_TONE.waiting,
  approved: PHASE_TONE.agreed,
  scheduled: PHASE_TONE.agreed,
  working: PHASE_TONE.working,
  signoff: 'decide',
  done: PHASE_TONE.done,
};
const WINDOW_TONE: Partial<Record<BoardWindow, string>> = { overdue: 'loss', today: 'risk' };

/** "Thu 24 Dec · in 1 d", "Today", "3 d late" or "Done Tue 22 Dec": the card's one time line. */
function When({ card }: { card: BoardCard }) {
  const { t } = useTranslation();
  const day = useDayWords();
  const { item } = card;
  if (item.stage === 'done' && item.doneOn)
    return <span className="pmb-when">{t('deskPm.doneOn', { day: day(item.doneOn) })}</span>;
  const words =
    card.inDays < 0
      ? `${day(item.plannedOn)} · ${t('pmBoard.late', { n: -card.inDays })}`
      : card.inDays === 0
        ? t('deskPm.today', { day: day(item.plannedOn) })
        : t('deskPm.inDays', { day: day(item.plannedOn), n: card.inDays });
  return (
    <span className="pmb-when" data-late={card.inDays < 0 || undefined}>
      {words}
    </span>
  );
}

/** One PM as a card: machine, where, its day, who is on it, and its one step. */
function Card({ card, step }: { card: BoardCard; step: StepOf }) {
  const { t } = useTranslation();
  const day = useDayWords();
  const { item } = card;
  const people = ('assignments' in item ? (item as PmDate).assignments : [])
    .map((a) => a.name)
    .join(', ');
  const planned = card.column === 'scheduled' || card.column === 'working';
  return (
    <li className="pmb-card" data-late={card.late || undefined}>
      <span className="pmb-card-top">
        <EntityChip kind="machine" id={item.machineId} label={item.machineCode} />
      </span>
      <span className="v2-sub pmb-line" title={item.planTitle}>
        {[item.cell, item.planTitle].filter(Boolean).join(' · ')}
      </span>
      <When card={card} />
      {card.startFrom ? (
        <span className="v2-sub pmb-line">
          {t('deskPm.startFrom', { day: day(card.startFrom) })}
        </span>
      ) : null}
      {people || planned ? (
        <span className="v2-sub pmb-line">{people || t('pmBoard.nobody')}</span>
      ) : null}
      <span className="pmb-act">{step(card, true)}</span>
    </li>
  );
}

function Column({
  id,
  cards,
  shown,
  step,
}: {
  id: BoardColumn;
  cards: BoardCard[];
  shown: boolean;
  step: StepOf;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const visible = all ? cards : cards.slice(0, COLUMN_CAP);
  const more = cards.length - COLUMN_CAP;
  return (
    <section
      className="pmb-col"
      data-tone={COLUMN_TONE[id]}
      data-shown={shown || undefined}
      aria-labelledby={`pmb-${id}`}
    >
      <header className="pmb-col-head">
        <h3 id={`pmb-${id}`} className="v2-h3">
          {t(`pmBoard.col.${id}`)}
        </h3>
        <span className="pmb-col-count" aria-label={t('pmBoard.count', { n: cards.length })}>
          {cards.length}
        </span>
        <span className="v2-sub pmb-col-sub" title={t(`pmBoard.col.${id}.sub`)}>
          {t(`pmBoard.col.${id}.sub`)}
        </span>
      </header>
      {cards.length === 0 ? (
        <p className="v2-sub pmb-empty">{t('pmBoard.empty')}</p>
      ) : (
        <ul className="pmb-cards">
          {visible.map((card) => (
            <Card key={card.item.id} card={card} step={step} />
          ))}
        </ul>
      )}
      {more > 0 ? (
        <button type="button" className="v2-btn v2-btn-small" onClick={() => setAll(!all)}>
          {all ? t('pmBoard.less') : t('pmBoard.more', { n: more })}
        </button>
      ) : null}
    </section>
  );
}

/** The due-day counts as the Desk's count tiles: each filters the first three columns; pressing it again shows all. */
function Windows({
  board,
  window,
  onWindow,
}: {
  board: Board;
  window: BoardWindow;
  onWindow: (w: BoardWindow) => void;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('pmBoard.windows')} className="v2-desk-counts pmb-windows">
      {WINDOWS.map((w) => (
        <button
          key={w}
          type="button"
          aria-pressed={window === w}
          className="v2-card v2-desk-count"
          data-tone={WINDOW_TONE[w]}
          onClick={() => onWindow(window === w ? 'all' : w)}
        >
          <span className="v2-kpi-value">{board.counts[w]}</span>
          <span className="v2-sub">{t(`pmBoard.window.${w}`)}</span>
        </button>
      ))}
    </div>
  );
}

const CHASE_CAP = 5;

/** The number Nimish asked for first: machines due within 7 days that production has not agreed, soonest first. */
function Chase({ board, step }: { board: Board; step: StepOf }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const rows = board.unapproved;
  if (rows.length === 0)
    return (
      <p className="v2-card pmb-chase" data-tone="gain">
        {t('pmBoard.chase.none')}
      </p>
    );
  const shown = all ? rows : rows.slice(0, CHASE_CAP);
  return (
    <section className="v2-card pmb-chase" data-tone="risk" aria-labelledby="pmb-chase">
      <header className="pmb-chase-head">
        <span className="v2-kpi-value">{rows.length}</span>
        <span className="v2-stack v2-gap-4">
          <h2 id="pmb-chase" className="v2-h3">
            {t('pmBoard.chase.title', { count: rows.length, n: rows.length })}
          </h2>
          <span className="v2-sub">{t('pmBoard.chase.sub')}</span>
        </span>
      </header>
      <ul className="pmb-chase-list">
        {shown.map((card) => (
          <li key={card.item.id} className="pmb-chase-row">
            <EntityChip kind="machine" id={card.item.machineId} label={card.item.machineCode} />
            <span className="pmb-what">
              <When card={card} />
              <span className="v2-sub">
                {t(
                  card.item.stage === 'proposed' ? 'pmBoard.chase.notAsked' : 'pmBoard.chase.asked',
                )}
              </span>
            </span>
            <span className="pmb-act">{step(card, false)}</span>
          </li>
        ))}
      </ul>
      {rows.length > CHASE_CAP ? (
        <button type="button" className="v2-btn v2-btn-small" onClick={() => setAll(!all)}>
          {all ? t('pmBoard.less') : t('pmBoard.chase.all', { n: rows.length })}
        </button>
      ) : null}
    </section>
  );
}

/** On a phone: one column at a time, picked by name and count; wide screens show every column and hide this. */
function StagePick({
  board,
  picked,
  onPick,
}: {
  board: Board;
  picked: BoardColumn;
  onPick: (c: BoardColumn) => void;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('pmBoard.stage')} className="pmb-pick">
      {BOARD_COLUMNS.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={picked === c}
          className="v2-btn v2-btn-small"
          onClick={() => onPick(c)}
        >
          {t(`pmBoard.col.${c}`)} <span className="pmb-col-count">{board.columns[c].length}</span>
        </button>
      ))}
    </div>
  );
}

/** The PM tab's board: the unagreed PMs due soon, the due-day counts, then the six columns of the flow. */
export function PmBoard({
  board,
  window,
  onWindow,
  step,
}: {
  board: Board;
  window: BoardWindow;
  onWindow: (w: BoardWindow) => void;
  step: StepOf;
}): ReactNode {
  const { t } = useTranslation();
  const day = useDayWords();
  const [picked, setPicked] = useState<BoardColumn>('waiting');
  return (
    <div className="pmb">
      <Chase board={board} step={step} />
      <Windows board={board} window={window} onWindow={onWindow} />
      {board.later > 0 ? (
        <p className="v2-sub">
          {t('pmBoard.later', { n: board.later, day: day(board.laterFrom) })}{' '}
          <Link to="/analytics/pm-dates">{t('pmBoard.later.link')}</Link>
        </p>
      ) : null}
      <StagePick board={board} picked={picked} onPick={setPicked} />
      <div className="pmb-cols" aria-label={t('pmBoard.columns')}>
        {BOARD_COLUMNS.map((c) => (
          <Column key={c} id={c} cards={board.columns[c]} shown={picked === c} step={step} />
        ))}
      </div>
    </div>
  );
}
