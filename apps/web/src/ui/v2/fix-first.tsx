/* eslint-disable i18next/no-literal-string -- icon names and class names only; every visible word comes in as a prop */
import { useId } from 'react';
import { EntityChip, type EntityChipProps } from './entity-chip.js';
import { Icon } from './icons.js';
import { KeyPill, type PillTone } from './key-pill.js';

/** One "Fix first" card as a screen's adapter wrote it from the engine's breach (ADR 0072). */
export type FixCardView = {
  id: string;
  tag: string;
  tone: PillTone;
  title: string;
  /** The size, printed big in the number face ("6.15 h"), and what it is held against ("MTTR · plant 2.39 h"). */
  size: string;
  sizeSub: string;
  why: string;
  /** The machines, cells or people it is about, each a chip. */
  entities?: EntityChipProps[];
  /** The one thing to do, a real link. */
  action: { label: string; href: string };
};

/**
 * Layer 2 of an issues-first page (ADR 0072, UX-RULES 8a): at most three cards, the worst first, each with what, how
 * big, why and one action. With no card, the one green line `allNormal` says nothing is past its trend or peers, and
 * the page stays short. Cards past the third are not drawn: the engine never sends more.
 */
export function FixFirst({
  title,
  sub,
  cards,
  allNormal,
}: {
  title: string;
  sub?: string;
  cards: readonly FixCardView[];
  allNormal: string;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="v2-fix-first">
      <div className="v2-fix-head">
        <h2 id={id} className="v2-h2">
          {title}
        </h2>
        {sub && cards.length > 0 ? <p className="v2-sub">{sub}</p> : null}
      </div>
      {cards.length === 0 ? (
        <p className="v2-fix-normal" role="status">
          <Icon name="check" size={14} />
          {allNormal}
        </p>
      ) : (
        <ul className="v2-fix-cards">
          {cards.slice(0, 3).map((card) => (
            <li key={card.id} className="v2-card v2-pad v2-fix-card">
              <KeyPill text={card.tag} tone={card.tone} />
              <h3 className="v2-h3">{card.title}</h3>
              {card.entities?.length ? (
                <div className="v2-fix-chips">
                  {card.entities.map((entity) => (
                    <EntityChip key={`${entity.kind}:${entity.id}`} {...entity} />
                  ))}
                </div>
              ) : null}
              <p className="v2-fix-size">
                <span className="v2-num">{card.size}</span>
                <span className="v2-sub">{card.sizeSub}</span>
              </p>
              <p className="v2-sub v2-fix-why">{card.why}</p>
              <a className="v2-btn v2-btn-ghost v2-fix-action" href={card.action.href}>
                {card.action.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
