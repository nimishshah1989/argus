import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import type { PersonAdmin } from '@uptimo/shared/people';
import { Drawer } from '../../../ui/v2/drawer.js';
import { AccessData } from './access-cell.js';
import { useAccessData } from './access-save.js';
import { PersonPage } from './PersonPage.js';

/** Shared floor phones (S81 foot): listed here, added and changed on their own page, which stays as it was. */
function Phones({ logins }: { logins: ReturnType<typeof useAccessData>['logins'] }) {
  const { t } = useTranslation();
  const phones = logins.filter((login) => login.shared);
  return (
    <section className="v2-card v2-pad v2-people-phones" aria-label={t('people.phones.title')}>
      <h2 className="v2-h3">{t('people.phones.title')}</h2>
      {phones.length === 0 ? (
        <p className="v2-sub">{t('people.phones.none')}</p>
      ) : (
        <ul>
          {phones.map((phone) => (
            <li key={phone.id}>
              {phone.username}
              {phone.cell ? ` · ${phone.cell}` : ''}
              {phone.active ? '' : ` · ${t('people.loginOff')}`}
            </li>
          ))}
        </ul>
      )}
      <p className="v2-people-actions">
        <Link className="v2-link" to="/settings/logins">
          {t('people.phones.manage')}
        </Link>
        <Link className="v2-link" to="/settings/access">
          {t('people.accessMap')}
        </Link>
      </p>
    </section>
  );
}

/**
 * The People page's access layer (S81): the Access column's data for every row, one person opened as a full page
 * from `?person=<id>` (so Back and a shared link both work), and the shared floor phones at the foot.
 */
export function PeopleAccess({ people, children }: { people: PersonAdmin[]; children: ReactNode }) {
  const { t } = useTranslation();
  const data = useAccessData(true);
  // one object per change of the map or the logins, so the list's spec is not rebuilt on every render
  const access = useMemo(
    () => ({ roles: data.roles, logins: data.logins }),
    [data.roles, data.logins],
  );
  const [params, setParams] = useSearchParams();
  const id = params.get('person');
  const person = id ? people.find((row) => row.id === id) : undefined;
  const close = () => {
    const rest = new URLSearchParams(params);
    rest.delete('person');
    setParams(rest);
  };
  return (
    <AccessData.Provider value={access}>
      {children}
      <Phones logins={data.logins} />
      <div className="v2-crud">
        <Drawer
          drawer={
            person && data.ready
              ? {
                  label: t('people.personPage', { name: person.name }),
                  id: person.id,
                  onClose: close,
                  content: (
                    <PersonPage
                      person={person}
                      people={people}
                      roles={data.roles}
                      logins={data.logins}
                      adminFloor={data.adminFloor}
                      onClose={close}
                    />
                  ),
                }
              : null
          }
        />
      </div>
    </AccessData.Provider>
  );
}
