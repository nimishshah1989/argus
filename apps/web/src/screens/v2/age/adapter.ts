import type { FiguresReply } from '@uptimo/shared/analytics';
import { kpiCard, sentence, verdictOf } from '../figures/point.js';
import {
  numberIn,
  pagesOf,
  sourceLine,
  type RegisterKpi,
  type Translate,
} from '../figures/read.js';
import { seeMachinesFor } from '../rows-behind/drill.js';
import { engineTable, type TableModel } from '../figures/table.js';
import { commonWords, tableWords } from '../figures/words.js';
import type { MixedSpec } from '../../../ui/chart/chart-spec.js';
import type { AgeModel } from './model.js';

type Band = { total: RegisterKpi; average: RegisterKpi };

/** The engine sends the bands twice, as totals then as averages per machine, in the same order: each band's pair. */
function bandsOf(kpis: RegisterKpi[]): Band[] {
  const half = kpis.length / 2;
  if (!Number.isInteger(half) || half === 0) return [];
  const pairs = kpis.slice(0, half).map((total, i) => ({ total, average: kpis[half + i]! }));
  return pairs.every(({ total, average }) => total.label === average.label) ? pairs : [];
}

const hoursOf = (band: Band): number => numberIn(band.average.value) ?? Number.NEGATIVE_INFINITY;

function bandTable(bands: Band[], t: Translate): TableModel {
  const c = commonWords(t);
  const title = t('v2m.age.bands');
  return engineTable(
    {
      title,
      header: [
        t('v2m.age.band'),
        t('v2m.age.hours'),
        t('v2m.age.fleet'),
        t('v2m.age.average'),
        t('v2m.age.how'),
      ],
      rows: bands.map(({ total, average }) => [
        total.label,
        total.value,
        total.sub ?? '',
        average.value,
        average.sub ?? '',
      ]),
    },
    { id: 'bands', title, words: tableWords(c, title, bands.length) },
  );
}

/**
 * The age combo (Bhavin's age chart): one category per band in the engine's order, its breakdown hours as bars (a loss)
 * and its average hours per machine as a line on the second axis. A band with no number leaves a gap. Under two bands
 * there is nothing to compare, so no chart.
 */
export function ageChart(bands: readonly Band[], t: Translate): AgeModel['chart'] {
  if (bands.length < 2) return undefined;
  const num = (value: string) => numberIn(value) ?? undefined;
  const spec: MixedSpec = {
    kind: 'mixed',
    title: t('elevate.age.title'),
    categoryLabel: t('v2m.age.band'),
    categories: bands.map((b) => b.total.label),
    bars: [
      { name: t('v2m.age.hours'), meaning: 'loss', values: bands.map((b) => num(b.total.value)) },
    ],
    line: { name: t('v2m.age.average'), values: bands.map((b) => num(b.average.value)) },
    legend: true,
  };
  return { spec, sub: t('elevate.age.sub'), aria: t('elevate.age.aria') };
}

/** The age analysis from the engine's `a8-age` figure; null while the engine has not computed it. */
export function ageModel(reply: FiguresReply, t: Translate): AgeModel | null {
  const bands = bandsOf(pagesOf(reply, 'a8-age')?.[0]?.kpis ?? []);
  if (bands.length === 0) return null;
  const c = commonWords(t);
  const source = sourceLine(c.source, reply.asOf);
  const worst = bands.reduce((a, b) => (hoursOf(b) > hoursOf(a) ? b : a));
  const first = bands[0]!;
  const drill = seeMachinesFor(reply, 'a8-age', t);
  const formula = t('analytics.guide.age.formula');
  const chart = ageChart(bands, t);
  return {
    verdict: verdictOf(
      sentence(t('v2m.age.headline'), {
        band: worst.average.label,
        hours: worst.average.value,
        youngBand: first.average.label,
        youngHours: first.average.value,
      }),
      t('analytics.guide.age.body2'),
      [t('analytics.guide.age.body1'), formula],
    ),
    kpis: bands.map(({ average }, i) => kpiCard(`band-${i}`, 'clock', average, formula)),
    ...(drill ? { drill } : {}),
    bands: bandTable(bands, t),
    ...(chart ? { chart } : {}),
    source,
    words: { why: c.why },
  };
}
