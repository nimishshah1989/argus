/* eslint-disable i18next/no-literal-string -- a section id only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getBrand, getMe } from '../../../api.js';
import { Panel } from '../../../ui/v2/panel.js';
import { PARK_PATH } from '../../analytics/shell/shell-data.js';
import { ChromeContext, EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { QuestionTabs } from '../section-tabs.js';
import { ParkedTickets } from '../dashboard/MovedFromToday.js';
import { PARKED } from './model.js';

/** The list of parked parts: what each is, where it was, and the way to open it. */
function ParkBody() {
  const { t } = useTranslation();
  return (
    <Panel title={t('review.park.title')} sub={t('review.park.lede')}>
      <ul className="v2-stack v2-gap-12" data-testid="parked">
        {PARKED.map((item) => (
          <li key={item.id} className="v2-park-item">
            <div>
              <p className="v2-h3">{t(item.name)}</p>
              <p className="v2-sub">{t(item.sub)}</p>
              <p className="v2-sub">{t('review.park.from', { place: t(item.from) })}</p>
            </div>
            {item.to ? (
              <Link to={item.to} className="v2-btn">
                {t('review.park.open')}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Park for later (Bhaven's review): a rail entry of its own, for the admin and the maintenance head. */
export function ParkRoute() {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav('park', role);
  return (
    <WhoContext.Provider value={{ role, company: brand || t('analytics.title'), section: 'park' }}>
      <ChromeContext.Provider value={<QuestionTabs pathname={PARK_PATH} />}>
        <EntityShell nav={nav} title={t('review.park.title')}>
          <ParkBody />
          <ParkedTickets />
        </EntityShell>
      </ChromeContext.Provider>
    </WhoContext.Provider>
  );
}
