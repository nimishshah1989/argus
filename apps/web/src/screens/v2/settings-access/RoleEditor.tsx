import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccessModule } from '@uptimo/domain';
import type { AccessMap, AccessRole } from '@uptimo/shared/access';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import {
  lockedFor,
  partRows,
  setLevel,
  toggleRight,
  type Draft,
  type PartRow,
  type SetLevel,
} from './model.js';

/** Each right of one part, ticked or not: for the plant that needs finer than None, View, Edit. */
function Rights(props: { part: PartRow; disabled: boolean; onToggle: (key: string) => void }) {
  const { t } = useTranslation();
  return (
    <ul className="v2-stack v2-gap-6">
      {props.part.rights.map((right) => (
        <li key={right.key} className="v2-row v2-gap-6">
          <label className="v2-row v2-gap-6">
            <input
              type="checkbox"
              checked={right.held}
              disabled={props.disabled || right.locked}
              onChange={() => props.onToggle(right.key)}
            />
            {t(`access.cap.${right.key}`, right.key)}
          </label>
          <KeyPill text={t(`access.detail.${right.kind}`)} tone="neutral" />
          {right.locked ? <KeyPill text={t('access.detail.locked')} tone="risk" /> : null}
        </li>
      ))}
    </ul>
  );
}

/** One part of the app: its name and what it covers, the level as three choices, and the rights behind a toggle. */
function Part(props: {
  part: PartRow;
  roleName: string;
  disabled: boolean;
  onLevel: (part: AccessModule, level: SetLevel) => void;
  onToggle: (key: string) => void;
}) {
  const { t } = useTranslation();
  const { part } = props;
  const [open, setOpen] = useState(false);
  const name = t(`access.module.${part.id}`, part.id);
  return (
    <li className="v2-card v2-pad v2-stack v2-gap-6">
      <div>
        <strong>{name}</strong>
        <p className="v2-sub">{t(`access.module.${part.id}.sub`, '')}</p>
      </div>
      <div className="v2-row v2-gap-8">
        <fieldset disabled={props.disabled}>
          <Segmented
            label={t('access.grid.levelFor', { module: name, role: props.roleName })}
            options={part.levels.map((level) => ({
              key: level,
              label: t(`access.level.${level}`),
            }))}
            // Custom presses none of the three: the pill beside them says how many rights are held.
            value={part.level as SetLevel}
            onChange={(level) => props.onLevel(part.id, level)}
          />
        </fieldset>
        {part.level === 'custom' ? (
          <KeyPill
            text={`${t('access.level.custom')} · ${t('access.level.customNote', { held: part.held, count: part.count })}`}
            tone="risk"
          />
        ) : null}
      </div>
      <button
        type="button"
        className="v2-btn v2-btn-ghost v2-btn-small"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {t(open ? 'access.detail.hide' : 'access.detail.show')}
      </button>
      {open ? <Rights part={part} disabled={props.disabled} onToggle={props.onToggle} /> : null}
    </li>
  );
}

/** The grid for one role: a line per part of the app. Every change goes into the draft; nothing is sent until Save. */
export function RoleEditor(props: {
  map: AccessMap;
  role: AccessRole;
  roleName: string;
  draft: Draft;
  disabled: boolean;
  onChange: (draft: Draft) => void;
}) {
  const { map, role, draft, onChange } = props;
  const locked = lockedFor(role, map);
  const held = (capabilities: string[]) => onChange({ ...draft, capabilities });
  return (
    <ul className="v2-stack v2-gap-8">
      {partRows(map, role, draft.capabilities).map((part) => (
        <Part
          key={part.id}
          part={part}
          roleName={props.roleName}
          disabled={props.disabled}
          onLevel={(id, level) => held(setLevel(draft.capabilities, id, level, locked))}
          onToggle={(key) => held(toggleRight(draft.capabilities, key, locked))}
        />
      ))}
    </ul>
  );
}
