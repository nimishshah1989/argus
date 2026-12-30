import { createContext, useContext, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LoginAdmin, PersonAdmin } from '@uptimo/shared/people';
import { AccessData } from './access-cell.js';
import { giveLogin } from './access-save.js';
import type { Level } from './levels.js';
import { proposedUsername } from './whatsapp-login.js';

/** The People list's rows, for the user ID pattern (employee codes of people who already have logins). */
export const PeopleRows = createContext<readonly PersonAdmin[]>([]);

/** Levels one tap may give; Engineer and Admin are given on the person's page, where their rights are shown. */
const QUICK_LEVELS = ['operator', 'technician', 'supervisor', 'head', 'plant_head'] as const;

const firstLevel = (person: PersonAdmin): Level =>
  person.team === 'production' ? 'operator' : 'technician';

/** What one send saves for a person with no login: a new login on the user ID and level shown. */
export type NewSave = { username: string; save: (password: string) => Promise<unknown> };

/**
 * No login yet (30 Dec): the proposed user ID and a level, both changeable, then one button makes the login and
 * opens WhatsApp. The user ID follows the company's pattern (Cosmos: cepl and the employee code) or the name.
 */
export function NewLogin(p: {
  person: PersonAdmin;
  logins: readonly LoginAdmin[];
  pending: boolean;
  send: (what: NewSave) => void;
  cancel: () => void;
}) {
  const { t } = useTranslation();
  const people = useContext(PeopleRows);
  const { roles } = useContext(AccessData);
  const [username, setUsername] = useState(() => proposedUsername(p.person, people, p.logins));
  const [level, setLevel] = useState<Level>(firstLevel(p.person));
  const id = useId();
  const typed = username.trim().toLowerCase();
  const save = (password: string) =>
    giveLogin({
      person: p.person,
      username: typed,
      temporaryPassword: password,
      level,
      roles,
      grants: [],
    });
  return (
    <span role="group" aria-label={t('people.whatsapp.newLogin', { name: p.person.name })}>
      <label htmlFor={`${id}-user`} className="v2-sub">
        {t('people.username')}
      </label>
      <input
        id={`${id}-user`}
        value={username}
        autoComplete="off"
        size={12}
        onChange={(e) => setUsername(e.target.value)}
      />
      <label htmlFor={`${id}-level`} className="v2-sub">
        {t('people.level')}
      </label>
      <select id={`${id}-level`} value={level} onChange={(e) => setLevel(e.target.value as Level)}>
        {QUICK_LEVELS.map((key) => (
          <option key={key} value={key}>
            {t(`people.role.${key}`)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="v2-btn v2-btn-secondary v2-btn-small"
        disabled={p.pending || typed.length < 3}
        onClick={() => p.send({ username: typed, save })}
      >
        {t('people.whatsapp.create')}
      </button>
      <button type="button" className="v2-btn v2-btn-ghost v2-btn-small" onClick={p.cancel}>
        {t('people.whatsapp.no')}
      </button>
    </span>
  );
}
