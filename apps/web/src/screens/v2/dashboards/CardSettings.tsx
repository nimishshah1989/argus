import { useTranslation } from 'react-i18next';
import type { DashboardItem } from '@uptimo/shared';
import type { FiguresReply } from '@uptimo/shared/analytics';
import type { MessageKey } from '@uptimo/shared/i18n';
import { widgetOf, type WidgetKind } from '@uptimo/domain/widgets';
import { Button } from '../../../ui/v2/button.js';
import type { Translate } from '../figures/read.js';
import { choicesOf, type Choice } from './choices.js';
import type { Board } from './use-board.js';

function ChoiceField({
  choice,
  first,
  onPick,
}: {
  choice: Choice;
  first: string;
  onPick: (value: string) => void;
}) {
  return (
    <label className="v2-dash-field">
      {choice.label}
      <select value={choice.value} onChange={(event) => onPick(event.target.value)}>
        {choice.numeric ? null : <option value="">{first}</option>}
        {choice.options.map((option) => (
          <option key={option.key} value={option.key}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * One card's settings: how it is drawn (the shapes its widget has) and its own filter, offered from what the figure
 * really holds. Every change shows on the card at once and is saved with the dashboard.
 */
export function CardSettings({
  item,
  at,
  reply,
  board,
}: {
  item: DashboardItem;
  at: number;
  /** The engine's reply for this card's own years, to offer its pages, numbers, tables and columns from. */
  reply: FiguresReply | undefined;
  board: Board;
}) {
  const { t } = useTranslation();
  const words: Translate = (key, values) => t(key as MessageKey, { ...values });
  const def = widgetOf(item.widget);
  if (!def) return null;
  const choices = choicesOf(item, reply, reply?.years ?? [], words);
  const pick = (choice: Choice) => (value: string) =>
    board.scope(at, choice.filter, value === '' ? null : choice.numeric ? Number(value) : value);
  return (
    <div className="v2-dash-form">
      <p className="v2-sub">{t(`wdg.q.${def.key}` as MessageKey)}</p>
      {def.shapes.length > 1 ? (
        <label className="v2-dash-field">
          {t('dsh.set.shape')}
          <select
            value={item.shape}
            onChange={(event) => board.reshape(at, event.target.value as WidgetKind)}
          >
            {def.shapes.map((shape) => (
              <option key={shape.kind} value={shape.kind}>
                {t(`dsh.kind.${shape.kind}` as MessageKey)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {choices.map((choice) => (
        <ChoiceField
          key={choice.filter}
          choice={choice}
          first={t(choice.filter === 'years' ? 'dsh.set.years.page' : 'dsh.set.first')}
          onPick={pick(choice)}
        />
      ))}
      <Button onClick={() => board.remove(at)}>
        {t('dsh.card.remove', { card: t(`wdg.t.${def.key}` as MessageKey) })}
      </Button>
    </div>
  );
}
