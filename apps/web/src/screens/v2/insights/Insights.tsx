import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getConfig, useAnalyticsInsights } from '../../../api.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ShowDetail } from '../../../ui/v2/show-detail.js';
import type { Translate } from '../figures/read.js';
import { blocksFor, type InsightBlock, type InsightPage } from './blocks.js';

/** One insight: its finding, its sentence and its rows in a closed "Show the numbers"; or its one grey line. */
function Block({ block, show }: { block: InsightBlock; show: string }) {
  if (block.state !== 'finding')
    return (
      <p className="v2-sub" role="status" data-insight={block.key}>
        {block.line}
      </p>
    );
  return (
    <div className="v2-stack v2-gap-8" data-insight={block.key}>
      <h3 className="v2-h3">{block.title}</h3>
      <p>{block.sentence}</p>
      <ShowDetail label={show}>
        <EngineTable table={block.table} headed />
      </ShowDetail>
    </div>
  );
}

/**
 * "What the records also show" (ADR 0077): a question page's insight blocks, after its chart and before "All the
 * numbers". A page with no blocks prints nothing.
 */
export function InsightsSection({ blocks }: { blocks: readonly InsightBlock[] }) {
  const { t } = useTranslation();
  if (blocks.length === 0) return null;
  return (
    <Panel title={t('v2in.heading')} sub={t('v2in.sub')}>
      <div className="v2-stack v2-gap-12">
        {blocks.map((block) => (
          <Block key={block.key} block={block} show={t('v2in.show')} />
        ))}
      </div>
    </Panel>
  );
}

/**
 * The live page's blocks from `GET /analytics/insights`. While it loads, or when the read fails or is refused, the
 * page shows nothing extra: the rest of the page never waits on it, and no number is invented in its place.
 */
export function LiveInsights({ page }: { page: InsightPage }) {
  const { t } = useTranslation();
  const insights = useAnalyticsInsights();
  const config = useQuery({
    queryKey: ['config'],
    queryFn: getConfig,
    enabled: page === 'register',
  });
  // The register's blocks name machines by code: wait for the machine list rather than say no machine qualifies.
  if (!insights.data || (page === 'register' && !config.data)) return null;
  const machines = config.data?.machines ?? [];
  const codeOf = (id: string) => machines.find((m) => m.id === id)?.code ?? null;
  const words: Translate = (key, values) => t(key, { ...values });
  return <InsightsSection blocks={blocksFor(page, insights.data, codeOf, words)} />;
}
