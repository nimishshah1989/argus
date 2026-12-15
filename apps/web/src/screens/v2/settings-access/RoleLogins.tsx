import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';
import { ApiError } from '../../../data/index.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { useLogins, useMoveLogin } from './data.js';
import { initialsOf } from '../../../ui/v2/entity-chip.js';
import { candidates, loginsOn } from './model.js';

/** The logins on the role, each with the button that takes it off. */
function On(props: {
  role: AccessRole;
  logins: LoginAdmin[];
  disabled: boolean;
  onRemove: (loginId: string) => void;
}) {
  const { t } = useTranslation();
  if (props.logins.length === 0) return <p className="v2-sub">{t('access.logins.none')}</p>;
  return (
    <ul className="v2-stack v2-gap-6">
      {props.logins.map((login) => (
        <li key={login.id} className="v2-row v2-gap-6">
          <span
            className="v2-avatar"
            data-initials={initialsOf(login.username)}
            aria-hidden="true"
          />
          <span>{login.username}</span>
          <button
            type="button"
            className="v2-btn v2-btn-ghost v2-btn-small"
            disabled={props.disabled}
            onClick={() => props.onRemove(login.id)}
          >
            {t('access.logins.remove', { username: login.username })}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Put a login on the role: choose it, then "Give role". The choice clears once it is sent. */
function Give(props: {
  logins: LoginAdmin[];
  disabled: boolean;
  onGive: (loginId: string) => void;
}) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState('');
  return (
    <div className="v2-row v2-gap-6">
      <label className="v2-select-field">
        {t('access.logins.give')}
        <select
          aria-label={t('access.logins.give')}
          value={picked}
          disabled={props.disabled}
          onChange={(e) => setPicked(e.target.value)}
        >
          <option value="">{t('access.logins.pick')}</option>
          {props.logins.map((login) => (
            <option key={login.id} value={login.id}>
              {`${login.username} · ${t(`people.role.${login.role}`)}`}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="v2-btn v2-btn-ghost"
        disabled={props.disabled || picked === ''}
        onClick={() => {
          props.onGive(picked);
          setPicked('');
        }}
      >
        {t('access.logins.giveSave')}
      </button>
    </div>
  );
}

/**
 * Who is on a role the plant made, and the way to put a login on it or take it off. A login taken off goes back to
 * the built-in role this one works like. Built-in roles are given on the Logins page, as before.
 */
export function RoleLogins({ role, disabled }: { role: AccessRole; disabled: boolean }) {
  const { t } = useTranslation();
  const logins = useLogins(!role.system);
  const move = useMoveLogin();
  if (role.system || !role.id)
    return (
      <p className="v2-sub">
        {t('access.logins.builtInHelp')}{' '}
        <Link to="/settings/logins" className="v2-link">
          {t('people.menu.logins')}
        </Link>
      </p>
    );
  const all = logins.data?.items ?? [];
  const on = loginsOn(role, all);
  const roleId = role.id;
  return (
    <section className="v2-stack v2-gap-6">
      <h3 className="v2-h3">{t('access.logins.title')}</h3>
      <On
        role={role}
        logins={on}
        disabled={disabled || move.isPending}
        onRemove={(loginId) => move.mutate({ loginId, body: { role: role.base } })}
      />
      <Give
        logins={candidates(role, all)}
        disabled={disabled || move.isPending}
        onGive={(loginId) => move.mutate({ loginId, body: { accessRoleId: roleId } })}
      />
      <ErrorNotice error={move.error instanceof ApiError ? move.error.message : ''} />
    </section>
  );
}
