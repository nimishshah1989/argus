/* eslint-disable i18next/no-literal-string -- ids, role keys and tones only; every visible word goes through t() */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AccessMap, AccessRole } from '@uptimo/shared/access';
import { getMe } from '../../../api.js';
import { holds, useOnline, viewingAs } from '../../../data/index.js';
import { viewState } from '../../../patterns/view-state.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { ScreenStates } from '../../../ui/v2/screen-states.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import { ChangeLog } from './ChangeLog.js';
import { AddRole } from './AddRole.js';
import { useAccessMap } from './data.js';
import { accessTakeaway, roleTag } from './model.js';
import { nameOf, RolePanel } from './RolePanel.js';
import { WholeMap } from './WholeMap.js';

const TAG_TONE = { builtIn: 'neutral', changed: 'risk', made: 'gain' } as const;

/** The roles, each with its tag and how many logins hold it; the chosen one is pressed. */
function RoleList(props: {
  roles: readonly AccessRole[];
  chosen: string;
  onChoose: (key: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <ul className="v2-row v2-gap-6 v2-access-roles" aria-label={t('access.roles')}>
      {props.roles.map((role) => {
        const tag = roleTag(role);
        return (
          <li key={role.key}>
            <button
              type="button"
              className="v2-btn v2-btn-ghost"
              aria-pressed={role.key === props.chosen}
              onClick={() => props.onChoose(role.key)}
            >
              <strong>{nameOf(role, t)}</strong>{' '}
              <KeyPill text={t(`access.role.${tag}`)} tone={TAG_TONE[tag]} />{' '}
              <span className="v2-sub">{t('access.role.logins', { count: role.logins })}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The map once read: the takeaway, the roles, the chosen role's grid, and the change log. */
function Loaded({ map, online }: { map: AccessMap; online: boolean }) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState(map.roles[0]?.key ?? '');
  const role = map.roles.find((r) => r.key === chosen) ?? map.roles[0];
  const take = accessTakeaway(map.roles);
  return (
    <>
      <Takeaway
        data={{
          text: t(take.changed > 0 ? 'access.takeaway' : 'access.takeaway.none', take),
          tone: 'neutral',
          tag: t('access.takeaway.tag'),
        }}
      />
      <WholeMap
        map={map}
        chosen={role?.key ?? ''}
        disabled={!online || viewingAs() !== null}
        onChoose={setChosen}
      />
      <div className="v2-stack v2-gap-12">
        <div className="v2-stack v2-gap-8">
          <RoleList roles={map.roles} chosen={role?.key ?? ''} onChoose={setChosen} />
          <AddRole disabled={!online} onAdded={(added) => setChosen(added.key)} />
        </div>
        {role ? (
          <RolePanel
            key={role.key}
            map={map}
            role={role}
            online={online}
            onGone={() => setChosen(map.roles[0]?.key ?? '')}
          />
        ) : null}
      </div>
      <ChangeLog />
    </>
  );
}

/**
 * Who sees what (S65, ADR 0130): the plant's admin sets, for each role, the level it holds on each part of the
 * app, makes roles of the plant's own, and sees every change. Open to whoever may change the access map.
 */
export function AccessView() {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const user = me.data?.user;
  const allowed = holds(user?.role, 'people.access_map');
  const map = useAccessMap(allowed);
  const online = useOnline();
  if (user && !allowed)
    return (
      <>
        <h2 className="v2-h2">{t('access.noAccess')}</h2>
        <p className="v2-crud-hint">{t('access.noAccess.body')}</p>
      </>
    );
  const state = viewState({
    online,
    hasData: map.data !== undefined,
    isEmpty: false,
    error: map.error,
  });
  return (
    <>
      <h2 className="v2-h2">{t('access.title')}</h2>
      <p className="v2-crud-hint">{t('access.intro')}</p>
      <ScreenStates loaded={{ state, model: map.data, retry: () => void map.refetch() }}>
        {(model) => <Loaded map={model} online={online} />}
      </ScreenStates>
    </>
  );
}
