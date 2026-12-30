import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Segment } from '../../../api.js';
import './add-machine.css';

/** The old picker's line under each kind, by the register's code; a register it did not know has none. */
const HINTS: Record<string, string> = {
  cnc: 'review.addMachine.hint.cnc',
  conventional: 'review.addMachine.hint.conventional',
  process: 'review.addMachine.hint.process',
  utility: 'review.addMachine.hint.utility',
  utilities: 'review.addMachine.hint.utility',
  dg: 'review.addMachine.hint.dg',
  robot: 'review.addMachine.hint.robot',
  robots: 'review.addMachine.hint.robot',
};

/**
 * Add machine, step one (Bhaven's review row 36, 22 Dec): pick the kind of machine, one button per register the plant
 * keeps in Settings, in its order, each with what it holds; step two is that kind's form.
 */
export function KindPicker({
  segments,
  onPick,
  other,
}: {
  segments: readonly Segment[];
  onPick: (segmentId: string) => void;
  /** Another way to add one, under the heading (Add from photos, ADR 0380). */
  other?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section className="v2-stack v2-gap-12" aria-label={t('review.addMachine.pick')}>
      <div>
        <h2 className="v2-h2">{t('review.addMachine.pick')}</h2>
        <p className="v2-sub">{t('review.addMachine.pickSub')}</p>
      </div>
      {other}
      <ul className="v2-stack v2-gap-8">
        {segments.map((segment) => {
          const hint = HINTS[segment.code.trim().toLowerCase()];
          return (
            <li key={segment.id}>
              <button
                type="button"
                className="v2-card v2-pad add-machine-kind"
                onClick={() => onPick(segment.id)}
              >
                <span className="v2-h3">{segment.name}</span>
                {hint ? <span className="v2-sub">{t(hint)}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
