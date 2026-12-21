import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useKeptState } from '../../../ui/v2/kept-place.js';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { DrillAction } from '../../../ui/v2/drill-action.js';
import { Button } from '../../../ui/v2/button.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import { ShowDetail } from '../../../ui/v2/show-detail.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import { DOC_REF } from '@uptimo/shared/doc-ref';
import { numberIn } from '../figures/read.js';
import { PlantWide } from '../dashboard/Parts.js';
import type { RegisterPageModel, RegistersModel } from './model.js';
import { registerSheets } from './sweep.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import { addedInYear, addedYears, expansionSpec } from './expansion.js';
import { Bubble } from '../dashboard/BubbleChart.js';
import { SectionHead } from '../../../ui/v2/section-head.js';
import { tileNumber, type RegisterGlance } from './glance.js';

/**
 * The register at a glance, before any table: its numbers in bold, then which of its own machines lose the most hours
 * (with the running share), breakdowns against hours sized by repair time, and the age profile. A register with no
 * breakdown on record says so in one line instead of drawing empty charts.
 */
export function Glance({ glance }: { glance: RegisterGlance }) {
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
export function RegisterNumbers({
  page,
  model,
}: {
  page: RegisterPageModel;
  model: RegistersModel;
}) {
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
export function Expansion({ tables }: { tables: RegisterPageModel['tables'] }) {
  const { t } = useTranslation();
  const spec = expansionSpec(tables, {
    title: t('elevate.expansion.title'),
    category: t('elevate.expansion.year'),
    total: t('elevate.expansion.total'),
    more: (n) => t('review.expansion.more', { n }),
  });
  if (!spec) return null;
  return (
    <div className="v2-stack v2-gap-12">
      <ChartCard
        spec={spec}
        sub={t('elevate.expansion.sub')}
        aria={t('elevate.expansion.aria')}
        numbers
      />
      <AddedInYear tables={tables} />
    </div>
  );
}

/**
 * The whole list of one year's machines, under the timeline (Bhaven's review row 35): the tooltip lists a few and is
 * cut at the chart's edge, so the full list of the year picked here is a table, newest year first.
 */
function AddedInYear({ tables }: { tables: RegisterPageModel['tables'] }) {
  const { t } = useTranslation();
  const years = addedYears(tables);
  const [open, setOpen] = useKeptState(false, 'register-added-open');
  const [picked, setPicked] = useKeptState('', 'register-added-year');
  const year = picked === '' ? years[0] : Number(picked);
  if (year === undefined) return null;
  if (!open)
    return (
      <div>
        <Button tier="secondary" small onClick={() => setOpen(true)}>
          {t('review.expansion.open')}
        </Button>
      </div>
    );
  const table = addedInYear(tables, year, t('review.expansion.listTitle', { year }));
  if (!table) return null;
  return (
    <div className="v2-stack v2-gap-8">
      <SelectField
        label={t('review.expansion.pick')}
        all={t('review.expansion.latest', { year: years[0] ?? year })}
        value={picked}
        options={years.map((y) => ({ key: String(y), label: String(y) }))}
        onChange={setPicked}
      />
      <EngineTable table={table} />
    </div>
  );
}

export function WorstFirst({ fix }: { fix: NonNullable<RegisterPageModel['fix']> }) {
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
export const SeeMachines = ({ drill }: { drill: RegistersModel['drill'] }) =>
  drill ? <DrillAction drill={drill} /> : null;

/** The insight cards, which read the whole plant: headed so, never read as this register's own. */
export function PlantInsights({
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
