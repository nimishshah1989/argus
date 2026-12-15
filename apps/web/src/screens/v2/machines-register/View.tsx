import { Fragment, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import { DrillAction } from '../../../ui/v2/drill-action.js';
import { Button } from '../../../ui/v2/button.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { FixFirst } from '../../../ui/v2/fix-first.js';
import { ShowDetail } from '../../../ui/v2/show-detail.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { DOC_REF } from '@uptimo/shared/doc-ref';
import { EntityShell } from '../entity/EntityShell.js';
import { numberIn } from '../figures/read.js';
import { PlantWide } from '../dashboard/Parts.js';
import { cardsAt } from '../fix-signals.js';
import type { RegisterPageModel, RegistersModel } from './model.js';
import { registerSheets } from './sweep.js';
import { expansionSpec } from './expansion.js';

const REGISTER_PARAM = 'register';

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
  const [all, setAll] = useState(false);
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

/**
 * The Machines register (S03, ADR 0072): one page per register (CNC, Conventional, Process, Utilities, DG, Robots).
 * Each opens with its verdict, then Fix first and the measured machines worst first when the reply measured that
 * register's breakdown hours, then "All the numbers", closed: its count, load and age cards, the controller and make
 * splits, the by-category table and the machine list, with the Excel download, then the plant-wide figures that
 * moved here from Today (ADR 0078): Machine data, failing faster, the bubble chart, the expansion timeline and the
 * machines by downtime. The register in view is in the URL, so
 * a link opens it and Back leaves it. A machine or a cell opens in the drawer.
 */
export function RegistersView({
  model,
  nav,
  title,
  insights,
}: {
  model: RegistersModel;
  nav: NavItem[];
  title: string;
  /** The insight blocks (ADR 0077): after the worst-first list, before All the numbers. */
  insights?: ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const page = model.pages.find((p) => p.id === params.get(REGISTER_PARAM)) ?? model.pages[0];
  const choose = (id: string) =>
    setParams(
      (was) => {
        const next = new URLSearchParams(was);
        next.set(REGISTER_PARAM, id);
        return next;
      },
      { replace: true },
    );
  return (
    <EntityShell nav={nav} title={title}>
      {page ? (
        <>
          <Segmented
            label={model.words.tabs}
            options={model.pages.map((p) => ({ key: p.id, label: p.label }))}
            value={page.id}
            onChange={choose}
          />
          <Verdict verdict={page.verdict} whyLabel={model.words.why} />
          {model.drill ? <DrillAction drill={model.drill} /> : null}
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
          {insights}
          <RegisterNumbers key={page.id} page={page} model={model} />
          <SourceLine text={model.source} />
        </>
      ) : null}
    </EntityShell>
  );
}
