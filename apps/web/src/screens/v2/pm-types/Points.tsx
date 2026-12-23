/* eslint-disable i18next/no-literal-string -- kinds, class names and keys only; every visible word goes through t() */
import { useTranslation } from 'react-i18next';
import { PM_READING_UNITS, type PmReadingUnit } from '@uptimo/shared/pm-checklist-item';
import { Button } from '../../../ui/v2/button.js';
import { newPoint, pasteLines, type PointDraft } from './points-model.js';

type RowProps = {
  point: PointDraft;
  n: number;
  change: (patch: Partial<PointDraft>) => void;
  paste: (text: string) => boolean;
  remove: () => void;
};

/** The unit and the two limits of a measurement; a limit left empty is no limit. */
function Limits({ point, n, change }: Pick<RowProps, 'point' | 'n' | 'change'>) {
  const { t } = useTranslation();
  const limit = (key: 'min' | 'max') => (
    <input
      type="text"
      inputMode="decimal"
      size={6}
      value={point[key]}
      placeholder={t(`pmtypes.point.${key}`)}
      aria-label={t(`pmtypes.point.${key}Of`, { n })}
      onChange={(e) => change({ [key]: e.target.value })}
    />
  );
  return (
    <span className="v2-ptype-limits">
      {limit('min')}
      {limit('max')}
      <select
        value={point.unit}
        aria-label={t('pmtypes.point.unitOf', { n })}
        onChange={(e) => change({ unit: e.target.value as PmReadingUnit })}
      >
        {PM_READING_UNITS.map((unit) => (
          <option key={unit}>{unit}</option>
        ))}
      </select>
    </span>
  );
}

function PointRow({ point, n, change, paste, remove }: RowProps) {
  const { t } = useTranslation();
  const isTick = point.kind === 'tick';
  return (
    <li className="v2-ptype-point">
      <input
        value={point.label}
        maxLength={isTick ? 200 : 120}
        placeholder={t(isTick ? 'pmtypes.point.tick' : 'pmtypes.point.reading')}
        aria-label={t('pmtypes.point.of', { n })}
        onChange={(e) => change({ label: e.target.value })}
        onPaste={(e) => {
          if (paste(e.clipboardData.getData('text'))) e.preventDefault();
        }}
      />
      {isTick ? null : <Limits {...{ point, n, change }} />}
      <label className="v2-target">
        <input
          type="checkbox"
          checked={point.mandatory}
          onChange={(e) => change({ mandatory: e.target.checked })}
        />
        {t('pmtypes.point.must')}
      </label>
      <button
        type="button"
        className="v2-btn v2-btn-ghost"
        aria-label={t('pmtypes.point.removeOf', { n })}
        onClick={remove}
      >
        {t('pmtypes.point.remove')}
      </button>
    </li>
  );
}

/** The points of a PM: one row each, a thing to tick or a measurement with its limits. */
export function PointsField(p: {
  points: PointDraft[];
  onChange: (points: PointDraft[]) => void;
  /** A check is ticked OK or not at the machine, so it takes no new measurements. */
  check: boolean;
}) {
  const { t } = useTranslation();
  const add = (kind: PointDraft['kind']) =>
    p.onChange([
      ...p.points,
      newPoint(
        kind,
        p.points.map((point) => point.key),
      ),
    ]);
  return (
    <fieldset className="v2-ptype-set">
      <legend>{t('pmtypes.field.points')}</legend>
      <ol className="v2-ptype-points">
        {p.points.map((point, i) => (
          <PointRow
            key={point.key}
            point={point}
            n={i + 1}
            change={(patch) =>
              p.onChange(p.points.map((one) => (one === point ? { ...one, ...patch } : one)))
            }
            paste={(text) => {
              const next = pasteLines(p.points, point.key, text);
              if (next) p.onChange(next);
              return next !== null;
            }}
            remove={() => p.onChange(p.points.filter((one) => one !== point))}
          />
        ))}
      </ol>
      <div className="v2-crud-actions">
        <Button small onClick={() => add('tick')}>
          {t('pmtypes.point.addTick')}
        </Button>
        {p.check ? null : (
          <Button small onClick={() => add('reading')}>
            {t('pmtypes.point.addReading')}
          </Button>
        )}
      </div>
      <p className="v2-crud-hint">{t('pmtypes.point.hint')}</p>
    </fieldset>
  );
}
