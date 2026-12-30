import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { AREA_IDS, areaState, subState, subsOf, withArea, withSub, type AreaId } from './areas.js';
import { TONE } from './access-cell.js';

/** A tick that can also read "some of this": a sub-right whose capabilities are only partly held. */
function Tick(p: {
  label: string;
  state: 'on' | 'part' | 'off';
  disabled: boolean;
  onChange: (on: boolean) => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = p.state === 'part';
  }, [p.state]);
  return (
    <label className="v2-target v2-people-tick">
      <input
        ref={box}
        type="checkbox"
        checked={p.state === 'on'}
        disabled={p.disabled}
        onChange={(e) => p.onChange(e.target.checked)}
      />
      {p.label}
    </label>
  );
}

function Area(p: {
  area: AreaId;
  grants: string[];
  keep: readonly string[];
  disabled: boolean;
  onChange: (grants: string[]) => void;
}) {
  const { t } = useTranslation();
  const state = areaState(p.grants, p.area);
  return (
    <fieldset className="v2-card v2-pad v2-people-area">
      <legend className="v2-h3">
        <Tick
          label={t(`people.area.${p.area}`)}
          state={state}
          disabled={p.disabled}
          onChange={(on) => p.onChange(withArea(p.grants, p.area, on, p.keep))}
        />
      </legend>
      <KeyPill tone={TONE[state]} text={t(`people.switch.${state}`)} />
      <p className="v2-sub">{t(`people.area.${p.area}.hint`)}</p>
      {subsOf(p.area).map((sub) => (
        <Tick
          key={sub}
          label={t(`people.sub.${p.area}.${sub}`)}
          state={subState(p.grants, p.area, sub)}
          disabled={p.disabled}
          onChange={(on) => p.onChange(withSub(p.grants, { area: p.area, sub }, on, p.keep))}
        />
      ))}
    </fieldset>
  );
}

/**
 * The four master switches with their sub-rights (S81). Ticking a master gives the whole area; a sub-right adds or
 * takes only its own rights. `keep` is what the server never lets an admin lose, so its box cannot clear it.
 */
export function PersonAreas(p: {
  grants: string[];
  keep: readonly string[];
  disabled: boolean;
  onChange: (grants: string[]) => void;
}) {
  return (
    <div className="v2-people-areas">
      {AREA_IDS.map((area) => (
        <Area key={area} area={area} {...p} />
      ))}
    </div>
  );
}
