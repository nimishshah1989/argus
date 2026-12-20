import { ChartCard } from '../../../ui/v2/chart-card.js';
import { PageActions } from '../../../ui/v2/button.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { DrillAction } from '../../../ui/v2/drill-action.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { EntityShell } from '../entity/EntityShell.js';
import { numberIn } from '../figures/read.js';
import { sheetsOf } from '../machines-register/sweep.js';
import type { AgeModel } from './model.js';

const AGE_FILE = 'age-analysis';

/**
 * Age analysis: the answer first (which band of machines loses the most hours each), a card per age band, then the
 * band table with the hours, the fleet behind each band and how its average was worked out.
 */
export function AgeView({ model, nav, title }: { model: AgeModel; nav: NavItem[]; title: string }) {
  return (
    <EntityShell nav={nav} title={title}>
      {/* The age table as an Excel file, as the old tool exported each table (Bhaven's review row 66). */}
      <PageActions>
        {model.drill ? <DrillAction drill={model.drill} bare /> : null}
        <DownloadExcel file={AGE_FILE} sheets={sheetsOf([model.bands])} />
      </PageActions>
      <Verdict verdict={model.verdict} whyLabel={model.words.why} />
      <TileSet items={model.kpis.map((kpi) => ({ kpi, n: numberIn(kpi.value) ?? Number.NaN }))} />
      {model.chart ? (
        <ChartCard spec={model.chart.spec} sub={model.chart.sub} aria={model.chart.aria} numbers />
      ) : null}
      <EngineTable table={model.bands} />
      <SourceLine text={model.source} />
    </EntityShell>
  );
}
