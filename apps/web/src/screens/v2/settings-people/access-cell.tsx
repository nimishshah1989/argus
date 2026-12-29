import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';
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

/** A person's personal login (the one access is set on); shared phones are listed apart. */
export const personalLogin = (logins: readonly LoginAdmin[], personId: string) =>
  logins.find((login) => login.personId === personId && !login.shared);

/** The link that opens a person as a full page, keeping the list's filters in the address. */
export const personHref = (id: string) => `?person=${encodeURIComponent(id)}`;

/** Where a person's personal login stands: its role and level, or nothing when they have no login. */
function useStanding(personId: string) {
  const { roles, logins } = useContext(AccessData);
  const login = personalLogin(logins, personId);
  return login ? standingOf(login, roles) : undefined;
}

/**
 * The person's level in one word: a built-in level, Engineer, a plant-made role by its name, or "No login" (quiet).
 * A switched-off person reads "Switched off" whatever their login says.
 */
export function LevelCell({ personId, active }: { personId: string; active: boolean }) {
  const { t } = useTranslation();
  const standing = useStanding(personId);
  if (!active) return <span className="v2-sub">{t('people.level.off')}</span>;
  if (!standing) return <span className="v2-sub">{t('people.login.none')}</span>;
  if (standing.level === 'engineer') return <>{t('people.level.engineer')}</>;
  if (standing.level) return <>{t(`people.role.${standing.level}`)}</>;
  return <>{standing.role?.name ?? t('people.level.own')}</>;
}

/**
 * The four parts of the app, always in the same four places so they line up down the list (29 Dec): the part's name for
 * all of it, the name and "(part)" for some of it (no legend needed), an empty place for none. A person with no login
 * has nothing to show.
 */
export function AccessCell({ personId }: { personId: string }) {
  const { t } = useTranslation();
  const role = useStanding(personId)?.role;
  if (!role) return null;
  return (
    <span className="v2-people-access">
      {AREA_IDS.map((area) => {
        const state = areaState(role.capabilities, area);
        return (
          <span
            key={area}
            className="v2-people-mark"
            data-state={state}
            title={t(`people.mark.${state}`, { area: t(`people.area.${area}`) })}
          >
            {state === 'off' ? null : t(`people.area.${area}`)}
            {state === 'part' ? (
              <span className="v2-people-part">{t('people.mark.partWord')}</span>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}

/** The row's own button: Open for a person with a login, Give login for one without. */
export const openWord = (logins: readonly LoginAdmin[], personId: string) =>
  personalLogin(logins, personId) ? ('people.open' as const) : ('people.giveLogin' as const);
