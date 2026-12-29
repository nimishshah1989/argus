import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin, PersonAdmin } from '@uptimo/shared/people';
import { giveLogin, patchLogin } from './access-save.js';
import type { Level } from './levels.js';

function useLoginChange() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSettled: () =>
      Promise.all(
        ['logins', 'people', 'access'].map((key) => client.invalidateQueries({ queryKey: [key] })),
      ),
  });
}

function Field(p: { id: string; label: string; value: string; set: (v: string) => void }) {
  return (
    <div className="v2-crud-field">
      <label htmlFor={p.id}>{p.label}</label>
      <input id={p.id} value={p.value} autoComplete="off" onChange={(e) => p.set(e.target.value)} />
    </div>
  );
}

/** No login yet: a username and a temporary password, on the level picked above. */
function Give(p: {
  person: PersonAdmin;
  level: Level | null;
  roles: AccessRole[];
  grants: string[];
}) {
  const { t } = useTranslation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const change = useLoginChange();
  const level = p.level;
  return (
    <section className="v2-card v2-pad" aria-label={t('people.giveLogin')}>
      <p>{t('people.noLogin', { name: p.person.name })}</p>
      <Field id="give-username" label={t('people.username')} value={username} set={setUsername} />
      <Field
        id="give-password"
        label={t('people.login.password')}
        value={password}
        set={setPassword}
      />
      <p className="v2-sub">{t('people.password.hint')}</p>
      {change.error ? <p role="alert">{change.error.message}</p> : null}
      <button
        type="button"
        className="v2-btn v2-btn-primary"
        disabled={!level || !username.trim() || !password || change.isPending}
        onClick={() =>
          level &&
          change.mutate(() =>
            giveLogin({
              person: p.person,
              username: username.trim(),
              temporaryPassword: password,
              level,
              roles: p.roles,
              grants: p.grants,
            }),
          )
        }
      >
        {t('people.giveLogin')}
      </button>
      {!level ? <p className="v2-sub">{t('people.giveLogin.pickLevel')}</p> : null}
    </section>
  );
}

/** A login: its name, a new temporary password, and switching it off or back on (on needs a new password). */
function Held({ login }: { login: LoginAdmin }) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const change = useLoginChange();
  const send = (body: { temporaryPassword?: string; active?: boolean }, note: string) =>
    change.mutate(() => patchLogin(login.id, body), {
      onSuccess: () => {
        setPassword('');
        setDone(note);
      },
    });
  return (
    <section className="v2-card v2-pad" aria-label={t('people.login')}>
      <p>
        {t('people.loginLine', { username: login.username })}
        {login.active ? '' : ` · ${t('people.loginOff')}`}
      </p>
      <Field id="new-password" label={t('people.newPassword')} value={password} set={setPassword} />
      <p className="v2-sub">{t('people.password.hint')}</p>
      {change.error ? <p role="alert">{change.error.message}</p> : null}
      {done ? <p role="status">{done}</p> : null}
      <div className="v2-people-actions">
        <button
          type="button"
          className="v2-btn v2-btn-secondary"
          disabled={!password || change.isPending}
          onClick={() =>
            send(
              login.active
                ? { temporaryPassword: password }
                : { temporaryPassword: password, active: true },
              t(login.active ? 'people.passwordSet' : 'people.loginOnDone'),
            )
          }
        >
          {login.active ? t('people.setPassword') : t('people.loginOn')}
        </button>
        {login.active ? (
          <button
            type="button"
            className="v2-btn v2-btn-ghost"
            disabled={change.isPending}
            onClick={() => send({ active: false }, t('people.loginOffDone'))}
          >
            {t('people.loginOffAsk')}
          </button>
        ) : null}
      </div>
    </section>
  );
}

export function PersonLogin(p: {
  person: PersonAdmin;
  login: LoginAdmin | undefined;
  level: Level | null;
  roles: AccessRole[];
  grants: string[];
}) {
  return p.login ? <Held login={p.login} /> : <Give {...p} />;
}
