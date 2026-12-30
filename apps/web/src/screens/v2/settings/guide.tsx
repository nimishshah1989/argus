import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import type { MessageKey } from '@uptimo/shared/i18n';
import { PageGuide, type PageGuideText } from './page-guide.js';
import type { PlantPage } from './pages.js';

/** A plant page, or Severity and SLA, which lives under the Desk but is listed with Maintenance. */
export type GuidePage = Exclude<PlantPage, 'home'> | 'sla';

/** The page a box points to as "Related": the one whose numbers or people this page depends on. */
const RELATED: Partial<Record<GuidePage, { to: string; label: MessageKey }>> = {
  ladder: { to: '/desk/settings', label: 'deskApp.severitySla' },
  logins: { to: '/settings/people', label: 'people.menu.people' },
  access: { to: '/settings/people', label: 'people.menu.people' },
  sla: { to: '/settings/ladder', label: 'plant.menu.ladder' },
};

/** The words of one page's box, from the catalogue (S84, ADR 0348). */
export function guideText(
  page: GuidePage | 'setupSheet',
  t: (key: MessageKey) => string,
): PageGuideText {
  const at = (part: string) => t(`settings.guide.${page}.${part}` as MessageKey);
  const related = page === 'setupSheet' ? undefined : RELATED[page];
  return {
    what: at('what'),
    changes: at('changes'),
    example: at('example'),
    ...(related
      ? { related: { text: at('related'), to: related.to, label: t(related.label) } }
      : {}),
  };
}

/** The box at the top of a Settings page: what it is, what it changes, an example. */
export function SettingsGuide({ page }: { page: GuidePage }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  // Company setup's sheet (`?sheet=`, S90) is its own screen with its own words.
  const shown = page === 'setup' && params.has('sheet') ? 'setupSheet' : page;
  return (
    <PageGuide
      key={shown}
      id={`settings.${shown}`}
      text={guideText(shown, t)}
      labels={{
        label: t('settings.guide.label'),
        what: t('settings.guide.what'),
        changes: t('settings.guide.changes'),
        example: t('settings.guide.example'),
        related: t('settings.guide.related'),
        hide: t('settings.guide.hide'),
        show: t('settings.guide.show'),
      }}
    />
  );
}
