/* eslint-disable i18next/no-literal-string -- icon names only; the visible word is the drill label */
import { useContext, type ReactNode } from 'react';
import { DrillOpenContext, type Drill } from './drill.js';
import { Icon } from './icons.js';

/**
 * A page's own control for the rows behind it: for a page whose cards each count something narrower than the rows the
 * engine named (one register, one age band), so the rows open from the page and not from a count they do not equal.
 * A key action (ADR 0150): the secondary tier; on a report page it sits in the page's action slot (`PageActions`).
 */
export function DrillAction({ drill, bare = false }: { drill: Drill; bare?: boolean }) {
  const open = useContext(DrillOpenContext);
  const button = (
    <button type="button" className="v2-btn v2-btn-secondary" onClick={() => open(drill)}>
      <Icon name="list" size={16} />
      {drill.label}
    </button>
  );
  /* `bare`: the button alone, for a row that already holds it (the page's action slot). */
  return bare ? button : <p className="v2-drill-action">{button}</p>;
}

/** A titled part of a screen that is not itself a card: its title and one quiet line, an action at the right, then its content. */
export function Section({
  title,
  sub,
  action,
  children,
}: {
  title: string;
  sub?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="v2-section" aria-label={title}>
      <div className="v2-section-head">
        <div>
          <h2 className="v2-h2">{title}</h2>
          {sub ? <p className="v2-sub">{sub}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
