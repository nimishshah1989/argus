import { useTranslation } from 'react-i18next';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { LinkButton } from '../../../ui/v2/button.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { DrillButton } from '../../../ui/v2/drill-button.js';
import { MoreToggle } from '../../../ui/v2/more-toggle.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Segs } from '../../../ui/v2/points.js';
import { RankedBars } from '../../../ui/v2/ranked-bars.js';
import { SectionHead } from '../../../ui/v2/section-head.js';
import { KpiCard, type KpiData } from '../../../ui/v2/kpi-card.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import { WhyToggle } from '../../../ui/v2/why-toggle.js';
import { numberIn } from '../figures/read.js';
import { Bubble } from './BubbleChart.js';
import { HeroBand } from './HeroBand.js';
import type { CardSection } from './cards.js';
import type { ChartModel, CostliestModel, PlantWideModel, WarningModel } from './model.js';
import { costliestRows } from './sweep.js';

/**
 * The Dashboard's pieces, drawn wherever their figures show (ADR 0078): Today draws its headline group with `Cards`;
 * the Breakdown explorer, the Machines register and Problem Analysis draw what moved to them with these same pieces.
 */

/** The problems that cost the most downtime as ranked bars, with the drill and, off Problem Analysis, the way there. */
export function Costliest({ costliest }: { costliest: CostliestModel }) {
  const { t } = useTranslation();
  const aside = (
    <>
      {costliest.drill ? <DrillButton drill={costliest.drill} /> : null}
      {costliest.link ? (
        <LinkButton href={costliest.link.href}>{costliest.link.label}</LinkButton>
      ) : null}
    </>
  );
  return (
    <Panel title={costliest.title} sub={costliest.sub} aside={aside}>
      {costliest.table ? (
        <RankedBars
          rows={costliestRows(costliest, (key, values) => t(key, { ...values }) as string)}
          label={costliest.title}
        />
      ) : (
        <p>{costliest.empty}</p>
      )}
    </Panel>
  );
}

/** The machines the engine's trend test calls worse than before, the first ones named, the rest behind "and N more". */
export function Warning({ warning }: { warning: WarningModel }) {
  return (
    <Panel title={warning.title} sub={warning.sub}>
      <p className="v2-lede">
        <Segs point={warning.headline} />
      </p>
      {warning.more ? (
        <MoreToggle label={warning.more.label}>
          <p className="v2-lede">
            <Segs point={warning.more.rest} />
          </p>
        </MoreToggle>
      ) : null}
      <WhyToggle label={warning.whyLabel} points={warning.why} />
    </Panel>
  );
}

/** The cards: one card stands alone, zero or not (Today's "Downtime already saved"); more share the kit's tile set. */
function Tiles({ kpis }: { kpis: KpiData[] }) {
  if (kpis.length === 0) return null;
  if (kpis.length === 1)
    return (
      <div className="v2-tile-set">
        <KpiCard kpi={kpis[0]!} />
      </div>
    );
  return <TileSet items={kpis.map((kpi) => ({ kpi, n: numberIn(kpi.value) ?? Number.NaN }))} />;
}

/** A group of cards under its heading; the lead card of the hero group keeps its `hero` mark. */
export function Cards({ section }: { section: CardSection }) {
  return (
    <section className="v2-stack v2-gap-12" aria-label={section.title}>
      <SectionHead title={section.title} sub={section.sub} />
      {section.band ? <HeroBand band={section.band} /> : null}
      <Tiles kpis={section.kpis.filter((kpi) => kpi !== section.band?.kpi)} />
    </section>
  );
}

/** One picture: the chart, the explorable bubble plot, or the line that stands where it would be. */
export function Picture({ chart }: { chart: ChartModel }) {
  if ('spec' in chart)
    return (
      <ChartCard spec={chart.spec} sub={chart.sub} aria={chart.aria} drill={chart.drill} numbers />
    );
  if ('bubble' in chart)
    return (
      <Bubble
        title={chart.title}
        sub={chart.sub}
        aria={chart.aria}
        bubble={chart.bubble}
        drill={chart.drill}
      />
    );
  return (
    <Panel title={chart.title}>
      <p role="status">{chart.note}</p>
    </Panel>
  );
}

/**
 * Everything plant-wide about the machines, in the order Today had it: Machine data, the machines failing faster, the
 * bubble chart and the expansion timeline, then every machine on the bubble chart. The Machines register draws it in
 * its "All the numbers" (ADR 0078).
 */
export function PlantWide({ plant }: { plant: PlantWideModel }) {
  return (
    <div className="v2-stack v2-gap-12">
      {plant.fleet ? <Cards section={plant.fleet} /> : null}
      {plant.warning ? <Warning warning={plant.warning} /> : null}
      {plant.charts.map((chart) => (
        <Picture key={chart.id} chart={chart} />
      ))}
      {plant.machines ? <EngineTable table={plant.machines} /> : null}
    </div>
  );
}
