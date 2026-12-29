import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import './people.css';
import { AREA_IDS, areaState, type SwitchState } from './areas.js';
import { standingOf } from './levels.js';

/** The access map and logins the list's Access column reads; the page provides them once for every row. */
export const AccessData = createContext<{ roles: AccessRole[]; logins: LoginAdmin[] }>({
  roles: [],
  logins: [],
});

export const TONE = { on: 'gain', part: 'decide', off: 'neutral' } as const satisfies Record<
  SwitchState,
  'gain' | 'decide' | 'neutral'
>;

/** On, part and off read by mark as well as colour, so the four fit one line. */
const ICON = { on: 'check', part: 'more', off: 'close' } as const;

/** A person's personal login (the one access is set on); shared phones are listed apart. */
export const personalLogin = (logins: readonly LoginAdmin[], personId: string) =>
  logins.find((login) => login.personId === personId && !login.shared);

/** The link that opens a person as a full page, keeping the list's filters in the address. */
export const personHref = (id: string) => `?person=${encodeURIComponent(id)}`;

/**
 * One cell per person: their level (a plant-made role by its name), the four switches, and Open. A person with no
 * login has no access to show yet; Open is where a login is given.
 */
export function AccessCell({ personId }: { personId: string }) {
  const { t } = useTranslation();
  const { roles, logins } = useContext(AccessData);
  const login = personalLogin(logins, personId);
  const standing = login ? standingOf(login, roles) : undefined;
  const role = standing?.role;
  const level =
    standing?.level === 'engineer'
      ? t('people.level.engineer')
      : role && !role.system
        ? (role.name ?? '')
        : null;
  return (
    <span className="v2-people-access">
      {level ? <span className="v2-sub">{level}</span> : null}
      {login && role
        ? AREA_IDS.map((area) => {
            const state = areaState(role.capabilities, area);
            return (
              <span
                key={area}
                title={`${t(`people.area.${area}`)}: ${t(`people.switch.${state}`)}`}
              >
                <KeyPill tone={TONE[state]} text={t(`people.area.${area}`)} icon={ICON[state]} />
              </span>
            );
          })
        : null}
      <Link className="v2-btn v2-btn-ghost v2-btn-small" to={personHref(personId)}>
        {login ? t('people.open') : t('people.giveLogin')}
      </Link>
    </span>
  );
}
