/* eslint-disable i18next/no-literal-string -- icon names and data attributes only; every visible word goes through t() */
import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';
import './people.css';
import { Icon } from '../../../ui/v2/icons.js';
import { AREA_IDS, areaState, type SwitchState } from './areas.js';
import { standingOf, type Level } from './levels.js';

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

/** Where a person stands, for the colour, the sort and the chips: a level, own rights, no login, or switched off. */
export type LevelState = Level | 'own' | 'none' | 'off';

/** The order a team's people are listed in (29 Dec): admins and heads first, then down the levels, then no login. */
export const LEVEL_RANK: readonly LevelState[] = [
  'admin',
  'plant_head',
  'head',
  'engineer',
  'supervisor',
  'technician',
  'operator',
  'own',
  'none',
  'off',
];

export function levelState(
  person: { id: string; active: boolean },
  roles: readonly AccessRole[],
  logins: readonly LoginAdmin[],
): LevelState {
  if (!person.active) return 'off';
  const login = personalLogin(logins, person.id);
  if (!login) return 'none';
  return standingOf(login, roles).level ?? 'own';
}

/** The level's own words: a built-in level, Engineer, own rights, no login or switched off. */
export function levelWord(state: LevelState, t: (key: string) => string, own?: string): string {
  if (state === 'off') return t('people.level.off');
  if (state === 'none') return t('people.login.none');
  if (state === 'engineer') return t('people.level.engineer');
  if (state === 'own') return own ?? t('people.level.own');
  return t(`people.role.${state}`);
}

/**
 * The person's level as a coloured pill, one colour per level and the same on every row (29 Dec, Nimish: "a properly
 * colour coded list"), with the word always inside so colour never says it alone. No login is amber with its icon;
 * switched off is grey.
 */
export function LevelCell({ personId, active }: { personId: string; active: boolean }) {
  const { t } = useTranslation();
  const { roles, logins } = useContext(AccessData);
  const state = levelState({ id: personId, active }, roles, logins);
  const login = personalLogin(logins, personId);
  const own = state === 'own' && login ? standingOf(login, roles).role?.name : undefined;
  return (
    <span className="v2-people-level-pill" data-people-level={state}>
      {state === 'none' ? <Icon name="alert" size={12} /> : null}
      {levelWord(state, t, own ?? undefined)}
    </span>
  );
}

/**
 * Access in one column (29 Dec, Nimish: the words at odd heights and "(part)" hanging under them looked weird): the parts
 * the person can open, as small even labels on one line. "Floor ✓" for all of it, "Desk some" for part of it (the
 * person's page lists which); a part they cannot open is left out.
 */
export function AccessCell({ personId }: { personId: string }) {
  const { t } = useTranslation();
  const role = useStanding(personId)?.role;
  if (!role) return null;
  return (
    <span className="v2-people-access">
      {AREA_IDS.map((area) => {
        const state = areaState(role.capabilities, area);
        if (state === 'off') return null;
        return (
          <span
            key={area}
            className="v2-people-area"
            data-state={state}
            title={t(`people.mark.${state}`, { area: t(`people.area.${area}`) })}
          >
            {t(`people.area.${area}`)}
            {state === 'on' ? (
              <>
                <Icon name="check" size={12} />
                <span className="v2-sr">{t('people.areaWord.on')}</span>
              </>
            ) : (
              <span className="v2-people-some">{t('people.areaWord.part')}</span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/** The row's own button: Open for a person with a login, Give login for one without. */
export const openWord = (logins: readonly LoginAdmin[], personId: string) =>
  personalLogin(logins, personId) ? ('people.open' as const) : ('people.giveLogin' as const);
