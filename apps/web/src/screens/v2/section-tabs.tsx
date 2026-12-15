import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getMe } from '../../api.js';
import { Segmented } from '../../ui/v2/segmented.js';
import { place, sectionsFor } from '../analytics/shell/shell-data.js';

/**
 * The one tab row above a page (ADR 0078 decision 1): the tabs of the question the page sits under, and only those, with
 * the page's own tab pressed. `pathname` and `search` name the page; the tabs are the ones this login's role may open.
 * A page the map does not place, or whose question has fewer than two tabs, draws no row.
 */
export function QuestionTabs({ pathname, search = '' }: { pathname: string; search?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const { section, tab } = place(sectionsFor(me?.role, me?.grants), pathname, search);
  if (!tab || section.tabs.length < 2) return null;
  return (
    <Segmented
      label={t('ashell.tabs', { section: t(section.label) })}
      options={section.tabs.map((each) => ({ key: each.to, label: t(each.label) }))}
      value={tab.to}
      onChange={(to) => navigate(to)}
    />
  );
}
