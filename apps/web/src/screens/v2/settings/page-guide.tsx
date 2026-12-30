import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { tierClass } from '../../../ui/v2/button.js';
import './page-guide.css';

/** The words of one page's box (S84, ADR 0348). `related` links the page this one depends on. */
export interface PageGuideText {
  what: string;
  changes: string;
  example: string;
  related?: { text: string; to: string; label: string };
}

/** The box's own labels, so the kit holds no words. */
export interface PageGuideLabels {
  label: string;
  what: string;
  changes: string;
  example: string;
  related: string;
  hide: string;
  show: string;
}

const KEY = (id: string) => `uptimo.guide.${id}`;

/** Whether this device hid the page's box. Storage may be off (private mode): then the box simply stays open. */
export function guideHidden(id: string): boolean {
  try {
    return window.localStorage.getItem(KEY(id)) === 'hidden';
  } catch {
    return false;
  }
}

function remember(id: string, hidden: boolean): void {
  try {
    if (hidden) window.localStorage.setItem(KEY(id), 'hidden');
    else window.localStorage.removeItem(KEY(id));
  } catch {
    /* storage off: the choice lasts until the page closes */
  }
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="v2-guide-row">
      <dt>{k}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * The same box at the top of every Settings page: what the page is, what it changes elsewhere, and an example. Open
 * the first time; after "Hide this" it is one line on that device, which opens it again.
 */
export function PageGuide({
  id,
  text,
  labels,
}: {
  id: string;
  text: PageGuideText;
  labels: PageGuideLabels;
}) {
  const [hidden, setHidden] = useState(() => guideHidden(id));
  const set = (next: boolean) => {
    remember(id, next);
    setHidden(next);
  };
  if (hidden)
    return (
      <div className="v2-guide v2-guide-closed" role="note" aria-label={labels.label}>
        <span className="v2-guide-line">{text.what}</span>
        <button type="button" className={tierClass('tertiary', true)} onClick={() => set(false)}>
          {labels.show}
        </button>
      </div>
    );
  return (
    <section className="v2-guide" aria-label={labels.label}>
      <dl>
        <Row k={labels.what}>{text.what}</Row>
        <Row k={labels.changes}>{text.changes}</Row>
        <Row k={labels.example}>{text.example}</Row>
        {text.related ? (
          <Row k={labels.related}>
            {text.related.text}{' '}
            <Link to={text.related.to} className="v2-link">
              {text.related.label}
            </Link>
          </Row>
        ) : null}
      </dl>
      <button type="button" className={tierClass('tertiary', true)} onClick={() => set(true)}>
        {labels.hide}
      </button>
    </section>
  );
}
