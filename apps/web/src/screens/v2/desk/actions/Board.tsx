/* eslint-disable i18next/no-literal-string -- class names, routes and data attributes only; every visible word goes through t() */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AckForm, type AckFormWords } from '../../../../ui/v2/domain/ack-form.js';
import { EntityChip } from '../../../../ui/v2/entity-chip.js';
import { entityHref } from '../../entity/href.js';
import type { ActionCard, ActionsBoard, Column } from './model.js';
import type { GiveBody } from './data.js';
import '../pm-tab/board.css';
import './actions.css';

/** Eight cards a column, then "Show more", as the PM board. */
const SHOWN = 8;

export interface BoardActs {
  people: readonly string[];
  saving: string | null;
  failed: { id: string; message: string } | null;
  onGive: (card: ActionCard, body: GiveBody) => void;
  onApprove: (card: ActionCard) => void;
}

function useFormWords(): AckFormWords {
  const { t } = useTranslation();
  return {
    title: t('deskActions.give'),
    ownerLabel: t('analytics.actionCenter.ownerLabel'),
    ownerNone: t('analytics.actionCenter.ownerNone'),
    dueLabel: t('analytics.actionCenter.dueLabel'),
    noteLabel: t('analytics.actionCenter.noteLabel'),
    save: t('deskActions.save'),
    cancel: t('analytics.actionCenter.cancel'),
  };
}

function Button({ card, acts, onForm }: { card: ActionCard; acts: BoardActs; onForm: () => void }) {
  const { t } = useTranslation();
  const busy = acts.saving === card.id;
  if (card.write.kind === 'approval')
    return (
      <button
        type="button"
        className="v2-btn v2-btn-small v2-btn-primary"
        aria-busy={busy}
        onClick={() => acts.onApprove(card)}
      >
        {t('deskActions.approve')}
      </button>
    );
  if (card.write.kind === 'open')
    return (
      <Link className="v2-btn v2-btn-small v2-btn-primary" to={card.write.to}>
        {t('deskActions.open')}
      </Link>
    );
  if (card.owner === '')
    return (
      <button type="button" className="v2-btn v2-btn-small" aria-busy={busy} onClick={onForm}>
        {t('deskActions.give')}
      </button>
    );
  if (card.machine === null) return null;
  return (
    <Link className="v2-btn v2-btn-small" to={entityHref({ kind: 'machine', id: card.machine })}>
      {t('deskActions.open')}
    </Link>
  );
}

function Card({ card, acts }: { card: ActionCard; acts: BoardActs }) {
  const { t } = useTranslation();
  const words = useFormWords();
  const [form, setForm] = useState(false);
  const who =
    card.owner === '' ? t('deskActions.nobody') : t('deskActions.owner', { name: card.owner });
  return (
    <li className="pmb-card dact-card" data-tone={card.column === 'fix' ? 'loss' : undefined}>
      {card.chips.length > 0 ? (
        <span className="pmb-card-top">
          {card.chips.map((chip) => (
            <EntityChip key={chip.id} {...chip} />
          ))}
        </span>
      ) : null}
      <strong className="dact-title">{card.title}</strong>
      {card.hours !== null ? (
        <span className="pmb-when">{t('deskActions.hours', { hours: card.hours })}</span>
      ) : null}
      {card.line ? (
        <span
          className={card.column === 'waiting' ? 'v2-sub pmb-line dact-wrap' : 'v2-sub pmb-line'}
        >
          {card.line}
        </span>
      ) : null}
      {card.column === 'waiting' ? null : <span className="v2-sub pmb-line">{who}</span>}
      {form ? (
        <AckForm
          words={words}
          people={acts.people}
          saving={acts.saving === card.id}
          onSave={(body) => {
            acts.onGive(card, body);
            setForm(false);
          }}
          onCancel={() => setForm(false)}
        />
      ) : (
        <span className="pmb-act">
          <Button card={card} acts={acts} onForm={() => setForm(true)} />
        </span>
      )}
      {acts.failed?.id === card.id ? (
        <p role="alert" className="v2-sub v2-seg-loss">
          {t('deskActions.failed', { message: acts.failed.message })}
        </p>
      ) : null}
    </li>
  );
}

function ColumnView({
  column,
  acts,
  shown: picked,
}: {
  column: Column;
  acts: BoardActs;
  shown: boolean;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const shown = all ? column.cards : column.cards.slice(0, SHOWN);
  const id = `dact-${column.id}`;
  return (
    <section
      className="pmb-col"
      data-tone={column.tone}
      aria-labelledby={id}
      data-shown={picked || undefined}
    >
      <div className="pmb-col-head">
        <h3 id={id} className="v2-h3">
          {t(`deskActions.col.${column.id}`)}
        </h3>
        <span
          className="pmb-col-count"
          aria-label={t('deskActions.count', { n: column.cards.length })}
        >
          {column.cards.length}
        </span>
        <span className="v2-sub pmb-col-sub" title={t(`deskActions.col.${column.id}.sub`)}>
          {t(`deskActions.col.${column.id}.sub`)}
        </span>
      </div>
      <ul className="pmb-cards">
        {shown.map((card) => (
          <Card key={card.id} card={card} acts={acts} />
        ))}
      </ul>
      {column.cards.length > SHOWN ? (
        <button type="button" className="v2-btn v2-btn-small" onClick={() => setAll(!all)}>
          {all ? t('deskActions.less') : t('deskActions.more', { n: column.cards.length - SHOWN })}
        </button>
      ) : null}
    </section>
  );
}

function Counts({ board }: { board: ActionsBoard }) {
  const { t } = useTranslation();
  const counts = [
    ['open', board.counts.open],
    ['nobody', board.counts.nobody],
    ['waiting', board.counts.waiting],
    ['given', board.counts.given],
  ] as const;
  return (
    <div className="v2-desk-counts pmb-windows">
      {counts.map(([key, n]) => (
        <p key={key} className="v2-card v2-desk-count">
          <span className="v2-kpi-value">{n}</span>
          <span className="v2-sub">{t(`deskActions.count.${key}`)}</span>
        </p>
      ))}
    </div>
  );
}

function Pick({
  board,
  current,
  onPick,
}: {
  board: ActionsBoard;
  current: string;
  onPick: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('deskActions.pick')} className="pmb-pick">
      {board.columns.map((column) => (
        <button
          key={column.id}
          type="button"
          aria-pressed={current === column.id}
          className="v2-btn v2-btn-small"
          onClick={() => onPick(column.id)}
        >
          {t(`deskActions.col.${column.id}`)}{' '}
          <span className="pmb-col-count">{column.cards.length}</span>
        </button>
      ))}
    </div>
  );
}

/** The board (wireframe S88): the counts, then one column per kind of next step; a phone shows one column at a time. */
export function ActionsBoardView({ board, acts }: { board: ActionsBoard; acts: BoardActs }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<string | null>(null);
  if (board.columns.length === 0)
    return <p className="v2-card v2-pad v2-sub">{t('deskActions.empty')}</p>;
  const current = board.columns.find((c) => c.id === picked)?.id ?? board.columns[0]!.id;
  return (
    <div className="pmb dact">
      <Counts board={board} />
      <Pick board={board} current={current} onPick={setPicked} />
      <div className="pmb-cols dact-cols" data-cols={board.columns.length}>
        {board.columns.map((column) => (
          <ColumnView key={column.id} column={column} acts={acts} shown={column.id === current} />
        ))}
      </div>
    </div>
  );
}
