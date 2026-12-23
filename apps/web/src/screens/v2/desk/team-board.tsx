import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useFrom } from './ticket-rows.js';
import type { TeamBoard, TeamCard, TeamModel } from './team-model.js';
import './team-board.css';

const COLUMNS = ['working', 'paused', 'notStarted'] as const;
type Column = (typeof COLUMNS)[number];
const TONE: Record<Column, string> = { working: 'plan', paused: 'risk', notStarted: 'neutral' };

/** One job: its ref and its time on one line, the machine, why it waits (or the problem), and who is on it. */
function Card({ card, column }: { card: TeamCard; column?: Column }) {
  const { t } = useTranslation();
  const from = useFrom();
  return (
    <li className="tmb-card">
      <Link to={`/desk/${card.id}`} state={from} className="tmb-link">
        <span className="v2-h3">
          {card.ref}
          {card.pm ? (
            <span className="v2-pill v2-pill-plan tmb-pm">{t('teamBoard.pm')}</span>
          ) : null}
        </span>
        <span className="v2-sub">{card.machine}</span>
        {card.detail ? (
          column === 'paused' ? (
            <span className="v2-pill v2-pill-risk tmb-reason">{card.detail}</span>
          ) : (
            <span className="v2-sub tmb-line" title={card.detail}>
              {card.detail}
            </span>
          )
        ) : null}
        {card.people.map((p) => (
          <span key={p.name} className="tmb-person">
            {p.name} <span className="v2-sub">· {p.role}</span>
          </span>
        ))}
        {column === 'paused' && card.people.length === 0 ? (
          <span className="v2-sub">{t('teamBoard.nobodyHolds')}</span>
        ) : null}
        {/* Last for a screen reader (ref, machine, state first); drawn top right. */}
        <span className="tmb-time">{card.time}</span>
      </Link>
    </li>
  );
}

/** Closed or cancelled jobs as the same cards, in a grid that fills the row. */
export function CardList({ cards }: { cards: TeamCard[] }): ReactNode {
  return (
    <ul className="tmb-cards tmb-grid">
      {cards.map((card) => (
        <Card key={card.id} card={card} />
      ))}
    </ul>
  );
}

/** The Team tab's jobs as three columns of cards; a phone stacks them. */
export function TeamBoardView({
  board,
  words,
}: {
  board: TeamBoard;
  words: TeamModel['words'];
}): ReactNode {
  const { t } = useTranslation();
  const title: Record<Column, string> = {
    working: words.workingNow,
    paused: words.waiting,
    notStarted: words.notStarted,
  };
  return (
    <div className="tmb-cols" aria-label={t('teamBoard.columns')}>
      {COLUMNS.map((c) => (
        <section key={c} className="tmb-col" data-tone={TONE[c]} aria-label={title[c]}>
          <header className="tmb-col-head">
            <h2 className="v2-h3">{title[c]}</h2>
            <span className="tmb-count">{board[c].length}</span>
            <span className="v2-sub tmb-col-sub">{t(`teamBoard.col.${c}.sub`)}</span>
          </header>
          {board[c].length === 0 ? (
            <p className="v2-sub tmb-empty">{c === 'working' ? words.nobody : words.none}</p>
          ) : (
            <ul className="tmb-cards">
              {board[c].map((card) => (
                <Card key={card.id} card={card} column={c} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
