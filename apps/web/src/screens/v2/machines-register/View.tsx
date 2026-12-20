import { Fragment, useContext, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useKeptState } from '../../../ui/v2/kept-place.js';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { Takeaway, type TakeawayData } from '../../../ui/v2/takeaway.js';
import { EngineTable, type TableModel } from '../../../ui/v2/domain/engine-table.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import { DrillAction } from '../../../ui/v2/drill-action.js';
import { Button } from '../../../ui/v2/button.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { FixFirst } from '../../../ui/v2/fix-first.js';
import { ShowDetail } from '../../../ui/v2/show-detail.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { DOC_REF } from '@uptimo/shared/doc-ref';
import type { DocHead } from '@uptimo/shared';
import { DocHeadBar } from '../doc-head/DocHeadBar.js';
import { ServerExcel } from '../doc-head/ServerExcel.js';
import { EntityShell } from '../entity/EntityShell.js';
import { numberIn } from '../figures/read.js';
import { PlantWide } from '../dashboard/Parts.js';
import { cardsAt } from '../fix-signals.js';
import type { RegisterPageModel, RegistersModel } from './model.js';
import { registerSheets, sheetsOf } from './sweep.js';
import { expansionSpec } from './expansion.js';
import { Bubble } from '../dashboard/BubbleChart.js';
import { SectionHead } from '../../../ui/v2/section-head.js';
import { tileNumber, type RegisterGlance } from './glance.js';
import { SplitOpen } from './split-open.js';
import './split-drill.css';

const REGISTER_PARAM = 'register';
const VIEW_PARAM = 'show';
/** The five register sheets as the old export heads them (Bhaven's review rows 24, 34). */
const MACHINES_XLSX = '/api/v1/reports/workbook.xlsx?part=machines';

/** The register's number and title when the plant has set none. */
export const machinesHead = (model: RegistersModel): Required<DocHead> => ({
  formNo: DOC_REF.machines,
  title: model.words.docTitle,
});

/** The document bar with the default number and title, where nothing is read (the gallery, the tests). */
const DefaultDocBar = ({ head }: { head: Required<DocHead> }) => (
  <DocHeadBar head={head}>
    <MachinesExcel />
  </DocHeadBar>
);

/** The machines list as the old export: the five register sheets, made by the server. */
export const MachinesExcel = () => (
  <ServerExcel
    path={MACHINES_XLSX}
    file={`machines-register-${new Date().toISOString().slice(0, 10)}`}
  />
);

/**
 * The register at a glance, before any table: its numbers in bold, then which of its own machines lose the most hours
 * (with the running share), breakdowns against hours sized by repair time, and the age profile. A register with no
 * breakdown on record says so in one line instead of drawing empty charts.
 */
function Glance({ glance }: { glance: RegisterGlance }) {
  const pictures = [
    glance.bubble ? (
      <Bubble
        key="bubble"
        title={glance.bubble.title}
        sub={glance.bubble.sub}
        aria={glance.bubble.aria}
        bubble={glance.bubble.model}
      />
    ) : null,
    glance.age ? (
      <ChartCard
        key="age"
        spec={glance.age.spec}
        sub={glance.age.sub}
        aria={glance.age.aria}
        numbers
      />
    ) : null,
  ].filter((part) => part !== null);
  return (
    <div className="v2-stack v2-gap-12 v2-register-glance">
      {glance.tiles.length > 0 ? (
        <TileSet items={glance.tiles.map((kpi) => ({ kpi, n: tileNumber(kpi) }))} />
      ) : null}
      {glance.quiet ? <p className="v2-register-quiet">{glance.quiet}</p> : null}
      {glance.ranked ? (
        <ChartCard
          spec={glance.ranked.spec}
          sub={glance.ranked.sub}
          aria={glance.ranked.aria}
          numbers
        />
      ) : null}
      {pictures.length > 0 ? <div className="v2-grid v2-grid-2">{pictures}</div> : null}
    </div>
  );
}

/**
 * Layer 4 of one register: its cards, its splits and lists with their lines, and the Excel download, closed; then the
 * plant-wide figures that moved here from Today (ADR 0078), the same on every register.
 */
function RegisterNumbers({ page, model }: { page: RegisterPageModel; model: RegistersModel }) {
  return (
    <ShowDetail label={model.words.allNumbers}>
      <div className="v2-stack">
        <TileSet items={page.kpis.map((kpi) => ({ kpi, n: numberIn(kpi.value) ?? Number.NaN }))} />
        {page.tables.map((table, i) => (
          <Fragment key={`${page.id}-${table.id}`}>
            {model.takeaways?.[`${page.id}-${table.id}`] ? (
              <Takeaway data={model.takeaways[`${page.id}-${table.id}`]!} />
            ) : null}
            {i === 0 ? (
              <DownloadExcel
                file={`machines-register-${new Date().toISOString().slice(0, 10)}`}
                sheets={registerSheets(page)}
                docRef={DOC_REF.machines}
              />
            ) : null}
            <EngineTable table={table} />
          </Fragment>
        ))}
        {model.plant ? <PlantWide plant={model.plant} /> : null}
      </div>
    </ShowDetail>
  );
}

/** Layer 3: the measured machines worst first, the first five as the wireframe draws them, then every one on asking. */
/** The fleet added year by year, stacked by segment, with the fleet so far (Bhavin's expansion timeline). */
function Expansion({ tables }: { tables: RegisterPageModel['tables'] }) {
  const { t } = useTranslation();
  const spec = expansionSpec(tables, {
    title: t('elevate.expansion.title'),
    category: t('elevate.expansion.year'),
    total: t('elevate.expansion.total'),
    more: (n) => t('review.expansion.more', { n }),
  });
  return spec ? (
    <ChartCard
      spec={spec}
      sub={t('elevate.expansion.sub')}
      aria={t('elevate.expansion.aria')}
      numbers
    />
  ) : null;
}

function WorstFirst({ fix }: { fix: NonNullable<RegisterPageModel['fix']> }) {
  const [all, setAll] = useKeptState(false, `register-worst:${fix.title}`);
  const { worst } = fix;
  if (!worst) return null;
  const folds = worst.rows.length > fix.top;
  const shown = all || !folds ? worst : { ...worst, rows: worst.rows.slice(0, fix.top) };
  return (
    <div className="v2-stack">
      <EngineTable table={shown} />
      {folds ? (
        <div>
          <Button onClick={() => setAll((was) => !was)}>{all ? fix.showTop : fix.showAll}</Button>
        </div>
      ) : null}
    </div>
  );
}

/** "See the N machines": the register in view, or every register when the page lists no machines of its own. */
const SeeMachines = ({ drill }: { drill: RegistersModel['drill'] }) =>
  drill ? <DrillAction drill={drill} /> : null;

/** The insight cards, which read the whole plant: headed so, never read as this register's own. */
function PlantInsights({
  words,
  children,
}: {
  words: RegistersModel['words'];
  children: ReactNode;
}) {
  return children ? (
    <section className="v2-stack v2-gap-12 v2-register-plant" aria-label={words.plantWide}>
      <SectionHead title={words.plantWide} sub={words.plantWideSub} />
      {children}
    </section>
  ) : null;
}

/** One table with its line, its own Excel download beside it, and its rows (Bhaven's review row 37). */
export function TableWithDownload({
  table,
  takeaway,
  file,
  docNo,
}: {
  table: TableModel;
  takeaway?: TakeawayData | null;
  file: string;
  docNo: string;
}) {
  const open = useContext(SplitOpen);
  return (
    <div className="v2-stack v2-gap-12">
      {takeaway ? <Takeaway data={takeaway} /> : null}
      <EngineTable
        table={table}
        onAction={open}
        aside={
          <DownloadExcel
            file={`${file}-${new Date().toISOString().slice(0, 10)}`}
            sheets={sheetsOf([table])}
            docRef={docNo}
          />
        }
      />
    </div>
  );
}

/**
 * A register's first view (Bhaven's review rows 29, 32, 37): how many machines it has, its own summary cards, and its
 * list of machines, biggest category first, with the Excel download. Nothing about breakdowns.
 */
function RegisterList({
  page,
  model,
  docNo,
}: {
  page: RegisterPageModel;
  model: RegistersModel;
  docNo: string;
}) {
  return (
    <div className="v2-stack">
      <SectionHead title={model.words.count[page.id] ?? page.label} />
      <SeeMachines drill={page.drill ?? model.drill} />
      {page.kpis.length > 0 ? (
        <TileSet items={page.kpis.map((kpi) => ({ kpi, n: numberIn(kpi.value) ?? Number.NaN }))} />
      ) : null}
      {page.list.map((table) => (
        <TableWithDownload
          key={`${page.id}-${table.id}`}
          table={table}
          takeaway={model.takeaways?.[`${page.id}-${table.id}`]}
          file={`machines-register-${page.id}`}
          docNo={docNo}
        />
      ))}
    </div>
  );
}

/**
 * A register's analytics (row 37): the controller, make and category splits, each on its own with its download, and
 * the fleet added year by year.
 */
function RegisterAnalytics({
  page,
  model,
  docNo,
}: {
  page: RegisterPageModel;
  model: RegistersModel;
  docNo: string;
}) {
  return (
    <div className="v2-stack v2-split-rows">
      <SectionHead title={model.words.analytics[page.id] ?? page.label} />
      {page.analytics.map((table) => (
        <TableWithDownload
          key={`${page.id}-${table.id}`}
          table={table}
          takeaway={model.takeaways?.[`${page.id}-${table.id}`]}
          file={`machines-register-${page.id}-${table.id}`}
          docNo={docNo}
        />
      ))}
      <Expansion tables={page.tables} />
    </div>
  );
}

/**
 * The register as it was before Bhaven's review, breakdowns first (row 25), kept whole and opened from Park for later
 * (`show=breakdowns`): the answer, Fix first, the machines worst first, the glance, the insight cards, every card and
 * table, and the plant-wide figures.
 */
function BreakdownView({
  page,
  model,
  insights,
}: {
  page: RegisterPageModel;
  model: RegistersModel;
  insights?: ReactNode;
}) {
  const location = useLocation();
  return (
    <>
      <Verdict verdict={page.verdict} whyLabel={model.words.why} />
      <SeeMachines drill={page.drill ?? model.drill} />
      {page.glance ? <Glance key={page.id} glance={page.glance} /> : null}
      {page.fix ? (
        <>
          <FixFirst
            title={page.fix.title}
            sub={page.fix.sub}
            cards={cardsAt(page.fix.signals, location)}
            allNormal={page.fix.allNormal}
          />
          <WorstFirst key={page.id} fix={page.fix} />
        </>
      ) : null}
      <Expansion tables={page.tables} />
      <PlantInsights words={model.words}>{insights}</PlantInsights>
      <RegisterNumbers key={page.id} page={page} model={model} />
    </>
  );
}

const LIST = 'list';
const ANALYTICS = 'analytics';
const BREAKDOWNS = 'breakdowns';
const MAP = 'map';

/** The register's tiles, its category row and its two views; the URL holds the register and the view, replaced in place. */
function useRegisterPlace(model: RegistersModel) {
  const [params, setParams] = useSearchParams();
  const page = model.pages.find((p) => p.id === params.get(REGISTER_PARAM)) ?? model.pages[0];
  const set = (key: string, value: string) =>
    setParams(
      (was) => {
        const next = new URLSearchParams(was);
        next.set(key, value);
        return next;
      },
      { replace: true },
    );
  return { page, view: params.get(VIEW_PARAM) ?? LIST, set };
}

/** The default views: the three tiles, the category row, List or analytics, and the category's page. */
function RegisterPages({
  model,
  page,
  view,
  set,
  docNo,
}: {
  model: RegistersModel;
  page: RegisterPageModel;
  view: string;
  set: (key: string, value: string) => void;
  docNo: string;
}) {
  return (
    <>
      <TileSet items={model.tiles.map((kpi) => ({ kpi, n: numberIn(kpi.value) ?? Number.NaN }))} />
      <Segmented
        label={model.words.tabs}
        options={model.pages.map((p) => ({ key: p.id, label: p.label }))}
        value={page.id}
        onChange={(id) => set(REGISTER_PARAM, id)}
      />
      <Segmented
        label={model.words.views}
        options={[
          { key: LIST, label: model.words.list },
          { key: ANALYTICS, label: model.words.analytics[page.id] ?? page.label },
        ]}
        value={view === ANALYTICS ? ANALYTICS : LIST}
        onChange={(key) => set(VIEW_PARAM, key)}
      />
      {view === ANALYTICS ? (
        <RegisterAnalytics key={page.id} page={page} model={model} docNo={docNo} />
      ) : (
        <RegisterList key={page.id} page={page} model={model} docNo={docNo} />
      )}
    </>
  );
}

/**
 * The Machines register (S03, ADR 0072), laid out as the plant's old tool after Bhaven's review (rows 25, 29, 32, 37):
 * the three tiles (total machines, utilities, DG sets), the category row (CNC, Conventional, Process, Utilities, DG,
 * Robots), then the category's list of machines first, or its analytics page (the controller, make and category
 * splits, each with its download, and the fleet added by year). Nothing about breakdowns: the register as it was
 * (`show=breakdowns`) opens from Park for later. A machine or a cell opens as a page.
 */
export function RegistersView({
  model,
  nav,
  title,
  insights,
  doc,
  drawer = null,
  map,
}: {
  model: RegistersModel;
  nav: NavItem[];
  title: string;
  /** The insight blocks (ADR 0077), on the breakdown view only. */
  insights?: ReactNode;
  /** The plant's document number and title and the bar that edits them (live); the defaults without. */
  doc?: { head: Required<DocHead>; bar: ReactNode };
  /** The page's own full-page form (Add machine, live only). */
  drawer?: DrawerSpec | null;
  /** The factory map (row 38, `show=map`): live only. */
  map?: (docNo: string) => ReactNode;
}) {
  const { page, view, set } = useRegisterPlace(model);
  const head = doc?.head ?? machinesHead(model);
  if (!page)
    return (
      <EntityShell nav={nav} title={title}>
        <SourceLine text={model.source} />
      </EntityShell>
    );
  const body =
    view === MAP && map ? (
      map(head.formNo)
    ) : view === BREAKDOWNS ? (
      <BreakdownView page={page} model={model} insights={insights} />
    ) : (
      <RegisterPages model={model} page={page} view={view} set={set} docNo={head.formNo} />
    );
  return (
    <EntityShell nav={nav} title={title} drawer={drawer}>
      {/* The map is every register at once: it carries its own download, not the machine list's document head. */}
      {view === MAP && map ? null : (doc?.bar ?? <DefaultDocBar head={head} />)}
      {body}
      <SourceLine text={model.source} />
    </EntityShell>
  );
}
