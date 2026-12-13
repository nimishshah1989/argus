/* eslint-disable i18next/no-literal-string -- URL parameter names and page ids only; every visible word goes through t() */
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Inbox } from '../screens/v2/dashboard/InboxCard.js';
import { EntityShell } from '../screens/v2/entity/EntityShell.js';
import { blocksFor, PAGE_INSIGHTS, type InsightPage } from '../screens/v2/insights/blocks.js';
import {
  fixtureCodeOf,
  insightsFixture,
  thinFixture,
} from '../screens/v2/insights/reply-fixture.js';
import { insightInbox } from '../screens/v2/insights/inbox.js';
import { InsightsSection } from '../screens/v2/insights/Insights.js';
import type { Translate } from '../screens/v2/figures/read.js';
import { useNav } from '../screens/v2/nav.js';

const pageOf = (value: string | null): InsightPage | 'today' =>
  value === 'today' || (value !== null && Object.hasOwn(PAGE_INSIGHTS, value))
    ? (value as InsightPage | 'today')
    : 'explorer';

/**
 * The insight blocks of `GET /analytics/insights` on their question pages (ADR 0077), on the invented plant:
 * `&page=explorer|register|manpower|checklist` draws that page's "What the records also show", `&page=today` the inbox
 * with the server's items, and `&state=thin` the first weeks on the floor, when every insight is one grey line.
 */
export default function V2InsightsView() {
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const page = pageOf(params.get('page'));
  const reply = params.get('state') === 'thin' ? thinFixture : insightsFixture;
  const section =
    page === 'today' || page === 'checklist'
      ? 'today'
      : page === 'register'
        ? 'machines'
        : page === 'manpower'
          ? 'people'
          : 'problems';
  const nav = useNav(section);
  const words: Translate = (key, values) => t(key, { ...values });
  if (page === 'today')
    return (
      <EntityShell nav={nav} title={t('analytics.screen.dashboard')}>
        <Inbox
          items={[]}
          extra={insightInbox(reply.inbox)}
          needs={{
            state: 'ready',
            title: t('analytics.needsNow.title'),
            counts: '',
            empty: t('analytics.needsNow.empty'),
            table: null,
          }}
        />
      </EntityShell>
    );
  return (
    <EntityShell nav={nav} title={t('v2in.heading')}>
      <InsightsSection blocks={blocksFor(page, reply, fixtureCodeOf, words)} />
    </EntityShell>
  );
}
