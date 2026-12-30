/* eslint-disable i18next/no-literal-string -- routes and section ids only; every visible word goes through t() */
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getBrand, getMe } from '../../../api.js';
import { ChromeContext, EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { QuestionTabs } from '../section-tabs.js';
import { FLOOR_PHONES_PATH } from './model.js';
import './floor-phones.css';

/** The login's role, for the buttons only its rights may show (the server decides again). */
export function useRole(): string | undefined {
  return useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
}

/** Every Floor phones page sits under Team, with Team's tabs above it. */
export function Frame({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation();
  const role = useRole();
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav('people', role);
  return (
    <WhoContext.Provider
      value={{ role, company: brand || t('analytics.title'), section: 'people' }}
    >
      <ChromeContext.Provider value={<QuestionTabs pathname={FLOOR_PHONES_PATH} />}>
        <EntityShell nav={nav} title={title}>
          {children}
        </EntityShell>
      </ChromeContext.Provider>
    </WhoContext.Provider>
  );
}

/** "Team › Floor phones" (› the person) above a page that opens from the list. */
export function Crumb({ extra }: { extra?: string }) {
  const { t } = useTranslation();
  return <p className="v2-sub">{extra ? `${t('fphone.crumb')} › ${extra}` : t('fphone.crumb')}</p>;
}
