import i18n from 'i18next';
import { ENGINE_DATA } from '../../../../../packages/domain/test/answer-key/fixture.js';
import { frozenActionCenter } from './action-center/frozen.js';
import { auditPackFixture } from './audit-pack/sample.js';
import { sparesSample } from './spares/sample.js';
import { sparesTiles } from './spares/model.js';
import { figureCards } from './audit-pack/model.js';
import { figuresOf as pmDateFigures } from './pm-dates/model.js';
import { SAMPLE as PM_DATES_SAMPLE } from './pm-dates/sample.js';
import { ageModel } from './age/adapter.js';
import { bdPmFromReply } from './bd-pm/live.js';
import { printedLog } from './breakdown-log/live.js';
import { pulseOf } from './breakdown-log/pulse.js';
import { pulseCards } from './breakdown-log/pulse-cards.js';
import { workbookLog } from './breakdown-log/source.js';
import { bottleneckFromReply } from './bottleneck/live.js';
import { categoryCellFromReply } from './category-cell/live.js';
import { cellLogModel } from './cell-change-log/adapter.js';
import { capacityTiles } from './capacity/model.js';
import { CAPACITY_SAMPLE } from './capacity/sample.js';
import { pmAnalysisTiles } from './pm-analysis/model.js';
import { dayTiles } from './pm-day/model.js';
import { PM_DAY_SAMPLE } from './pm-day/sample.js';
import { PM_ANALYSIS_SAMPLE } from './pm-analysis/sample.js';
import { compareFixture } from './compare/fixture.js';
import { COMPARABLE } from './compare/fixture-rows.js';
import { dashboardModel } from './dashboard/adapter.js';
import { drillPageOf } from './today-drill/model.js';
import { DRILL_KINDS } from './today-drill/read.js';
import { movedModel } from './dashboard/moved.js';
import { dataChecklistFixture } from './data-checklist/fixture.js';
import { energyFromReply } from './energy/live.js';
import { catalogue } from './figures/live.js';
import { codeOfUuid, realReply } from './figures/real-reply.js';
import { fixFinderFromReply } from './fix-finder/live.js';
import { footprintModel } from './footprint/adapter.js';
import { forecastLabFromReply } from './forecast-lab/live.js';
import { machinePageModel } from './machine/adapter.js';
import { registersModel } from './machines-register/adapter.js';
import { manpowerFromReply } from './manpower/live.js';
import { moneyMattersModel } from './money-matters/adapter.js';
import { monthlyReportFromReply } from './monthly-report/live.js';
import { explorerFromReply } from './mttr-mtbf/live.js';
import { oemModel } from './oem/adapter.js';
import { pmCalendarFromStandIn } from './pm-calendar/source.js';
import { problemAnalysisFromReply } from './problem-analysis/live.js';
import { shiftKpisFromReply } from './shift-kpis/live.js';
import { teamFocusFixture } from './team-focus/fixture.js';

/** The log's pulse above its table (15 Dec): four tiles and the 30-day combo, from the workbook's log. */
function logPulseCards(t: typeof catalogue) {
  const pulse = pulseOf(printedLog(workbookLog, i18n.t.bind(i18n)));
  return pulse ? pulseCards(pulse, t) : null;
}

/** The cell moves page as a head sees it. */
const cellLog = (
  reply: Parameters<typeof cellLogModel>[0],
  t: Parameters<typeof cellLogModel>[1],
) => cellLogModel(reply, t, { codeOf: () => null, role: 'head', today: reply.asOf });

/** The frozen plant's machines, as the screens read them. */
const machinesOf = () =>
  ENGINE_DATA.machines.map((m) => ({
    id: m.id,
    code: m.code,
    category: m.category ?? null,
    cell: m.cell ?? null,
  }));

/**
 * Every v2 screen that draws a KPI card, a figure tile or a chart card, built from the frozen 11 November engine reply
 * or the screen's own fixture: what the destinations guard (`destinations.test.ts`) walks. Test-only.
 */
/** Every drill-down page Today's cards open (Bhaven's review row 18), from the same reply. */
const todayDrills = (reply: ReturnType<typeof realReply>) =>
  DRILL_KINDS.map((kind) => drillPageOf(kind, reply, new URLSearchParams(), catalogue as never));

export function cardModels(): Record<string, () => Promise<unknown> | unknown> {
  const reply = realReply();
  const machines = machinesOf();
  const t = catalogue;
  // ADR 0078: what moved off Today is drawn on its question page, so its cards are walked there.
  const moved = movedModel({ reply, machines }, t);
  return {
    dashboard: () =>
      dashboardModel(
        { reply, open: { tickets: [], now: `${reply.asOf}T09:00:00.000Z` }, board: null, machines },
        t,
      ),
    'action-center': () => frozenActionCenter(),
    age: () => ageModel(reply, t),
    'audit-pack': () => figureCards(auditPackFixture, t, 30),
    'pm-dates': () => pmDateFigures(PM_DATES_SAMPLE, t),
    'bd-pm': () => bdPmFromReply(reply),
    'breakdown-log': () => logPulseCards(t),
    bottleneck: () => bottleneckFromReply(reply, (id: string) => codeOfUuid(id) ?? id),
    capacity: () => capacityTiles(CAPACITY_SAMPLE, t),
    'pm-analysis': () => pmAnalysisTiles(PM_ANALYSIS_SAMPLE, t),
    'pm-day': () => dayTiles(PM_DAY_SAMPLE, t),
    'category-cell': () => categoryCellFromReply(reply),
    'cell-change-log': () => cellLog(reply, t),
    compare: () => compareFixture({ a: COMPARABLE[0] ?? '', b: COMPARABLE[1] ?? '' }),
    'data-checklist': () => dataChecklistFixture,
    energy: () => energyFromReply(reply),
    'fix-finder': () => fixFinderFromReply(reply),
    footprint: () => footprintModel(reply, t),
    'forecast-lab': () => forecastLabFromReply(reply),
    machine: () =>
      machinePageModel(
        reply,
        {
          param: machines[0]!.code,
          machines: ENGINE_DATA.machines as never,
          tickets: [],
          timeZone: 'Asia/Kolkata',
        },
        t,
      ),
    'machines-register': () => registersModel(reply, t, moved),
    manpower: () => manpowerFromReply(reply),
    'money-matters': () => moneyMattersModel(reply, t as never, { money: true }),
    'monthly-report': () => monthlyReportFromReply(reply),
    'mttr-mtbf': () => explorerFromReply(reply, moved),
    oem: () => oemModel(reply, t, { mayDecide: false }),
    'pm-calendar': () => pmCalendarFromStandIn({ range: null }),
    'problem-analysis': () => problemAnalysisFromReply(reply, moved),
    spares: () =>
      sparesTiles({ list: sparesSample, names: 1, waiting: 2 }, (k, v) =>
        t(k as never, (v ?? {}) as Record<string, string | number>),
      ),
    'shift-kpis': () => shiftKpisFromReply(reply),
    'team-focus': () => teamFocusFixture,
    'today-drill': () => todayDrills(reply),
  };
}
