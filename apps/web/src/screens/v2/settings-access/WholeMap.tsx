/* eslint-disable i18next/no-literal-string -- level codes and class names only; every visible word goes through t() */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccessModule } from '@uptimo/domain';
import type { AccessMap, AccessRole } from '@uptimo/shared/access';
import { ApiError } from '../../../data/index.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { useSaveRole } from './data.js';
import { lockedFor, partRows, setLevel, type PartRow, type SetLevel } from './model.js';
import { nameOf } from './RolePanel.js';
import './access.css';

/** One cell: this role's level on this part, as a choice. Custom is shown but cannot be chosen from here. */
function Cell(props: {
  part: PartRow;
  label: string;
  disabled: boolean;
  onLevel: (level: SetLevel) => void;
}) {
  const { t } = useTranslation();
  const { part } = props;
  return (
    <select
      className="v2-target"
      aria-label={props.label}
      value={part.level}
      disabled={props.disabled}
      onChange={(e) => props.onLevel(e.target.value as SetLevel)}
    >
      {part.levels.map((level) => (
        <option key={level} value={level}>
          {t(`access.level.${level}`)}
        </option>
      ))}
      {part.level === 'custom' ? (
        <option value="custom" disabled>
          {t('access.level.custom')}
        </option>
      ) : null}
    </select>
  );
}

/** The column heads: the parts column, then a button per role that opens that role below. */
function Heads(props: { map: AccessMap; chosen: string; onChoose: (key: string) => void }) {
  const { t } = useTranslation();
  return (
    <thead>
      <tr>
        <th scope="col">{t('access.grid.part')}</th>
        {props.map.roles.map((role) => (
          <th key={role.key} scope="col">
            <button
              type="button"
              className="v2-btn v2-btn-ghost v2-btn-small"
              aria-pressed={role.key === props.chosen}
              onClick={() => props.onChoose(role.key)}
            >
              {nameOf(role, t)}
            </button>
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** A line per part of the app, a cell per role. */
function Lines(props: {
  map: AccessMap;
  disabled: boolean;
  onLevel: (role: AccessRole, part: AccessModule, level: SetLevel) => void;
}) {
  const { t } = useTranslation();
  const { map } = props;
  const rows = new Map(map.roles.map((role) => [role.key, partRows(map, role, role.capabilities)]));
  return (
    <tbody>
      {map.modules.map((module, i) => (
        <tr key={module.id}>
          <th scope="row">{t(`access.module.${module.id}`, module.id)}</th>
          {map.roles.map((role) => {
            const part = rows.get(role.key)![i]!;
            return (
              <td key={role.key}>
                <Cell
                  part={part}
                  label={t('access.grid.levelFor', {
                    module: t(`access.module.${module.id}`, module.id),
                    role: nameOf(role, t),
                  })}
                  disabled={props.disabled}
                  onLevel={(level) => props.onLevel(role, part.id, level)}
                />
              </td>
            );
          })}
        </tr>
      ))}
    </tbody>
  );
}

/**
 * The whole access map on one table: a column per role, a line per part of the app, and the level where they meet.
 * Choosing a level saves that one cell at once and says so; the finer rights, a role's name and its logins are in
 * the role's own section below, opened from its column head.
 */
export function WholeMap(props: {
  map: AccessMap;
  chosen: string;
  disabled: boolean;
  onChoose: (key: string) => void;
}) {
  const { t } = useTranslation();
  const { map } = props;
  const [done, setDone] = useState('');
  const save = useSaveRole(() => undefined);
  const set = (role: AccessRole, part: AccessModule, level: SetLevel) => {
    const capabilities = setLevel(role.capabilities, part, level, lockedFor(role, map));
    setDone('');
    save.mutate(
      { key: role.key, patch: { capabilities } },
      {
        onSuccess: () =>
          setDone(
            t('access.map.saved', {
              role: nameOf(role, t),
              module: t(`access.module.${part}`),
              level: t(`access.level.${level}`),
            }),
          ),
      },
    );
  };
  return (
    <section className="v2-stack v2-gap-6" aria-label={t('access.map.title')}>
      <h3 className="v2-h3">{t('access.map.title')}</h3>
      <p className="v2-sub">{t('access.map.help')}</p>
      <div className="v2-card v2-access-map">
        <div className="v2-table-scroll">
          <table className="v2-table">
            <Heads map={map} chosen={props.chosen} onChoose={props.onChoose} />
            <Lines map={map} disabled={props.disabled || save.isPending} onLevel={set} />
          </table>
        </div>
      </div>
      {done ? <p role="status">{done}</p> : null}
      <ErrorNotice error={save.error instanceof ApiError ? save.error.message : ''} />
    </section>
  );
}
