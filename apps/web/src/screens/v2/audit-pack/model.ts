import type { Translate } from '../figures/read.js';
import type { AuditPackFigures, AuditPackSummary, AuditRegisterSummary } from '@uptimo/shared';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import { screenHref } from '../destinations.js';

/** The periods the screen offers. A preset is a plain calendar rule; `custom` lets the person pick both days. */
export type Preset = 'lastMonth' | 'lastQuarter' | 'last12' | 'custom';

export const PRESETS: readonly Preset[] = ['lastMonth', 'lastQuarter', 'last12', 'custom'];

const pad = (n: number): string => String(n).padStart(2, '0');
const day = (y: number, m: number, d: number): string => `${y}-${pad(m)}-${pad(d)}`;
const lastOf = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** `today` is a plant day, `YYYY-MM-DD`. The period is whole calendar months or quarters, or the last 365 days. */
export function periodFor(
  preset: Exclude<Preset, 'custom'>,
  today: string,
): { from: string; to: string } {
  const [y = 0, m = 1] = today.split('-').map(Number);
  if (preset === 'lastMonth') {
    const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
    return { from: day(py, pm, 1), to: day(py, pm, lastOf(py, pm)) };
  }
  if (preset === 'lastQuarter') {
    const quarter = Math.floor((m - 1) / 3);
    const [qy, startMonth] = quarter === 0 ? [y - 1, 10] : [y, (quarter - 1) * 3 + 1];
    return {
      from: day(qy, startMonth, 1),
      to: day(qy, startMonth + 2, lastOf(qy, startMonth + 2)),
    };
  }
  const start = new Date(Date.UTC(y, m - 1, Number(today.slice(8, 10))) - 364 * 86_400_000);
  return {
    from: day(start.getUTCFullYear(), start.getUTCMonth() + 1, start.getUTCDate()),
    to: today,
  };
}

/** Red when under half ready, amber when not yet complete, green when every check passes. */
export const readyTone = (ready: number): 'loss' | 'risk' | 'gain' =>
  ready >= 100 ? 'gain' : ready >= 50 ? 'risk' : 'loss';

/** One line per thing to fix across the whole pack: the registers' own gaps, then the form headers not set. */
export function fixes(
  summary: AuditPackSummary,
): { key: string; text: string; tone: 'loss' | 'risk' }[] {
  const out: { key: string; text: string; tone: 'loss' | 'risk' }[] = [];
  for (const r of summary.registers)
    for (const g of r.gaps) out.push({ key: `${r.id}:${g}`, text: g, tone: 'loss' });
  return out;
}

/** How many of the registers have at least one form header field not set. */
export const formsNotSet = (registers: readonly AuditRegisterSummary[]): number =>
  registers.filter((r) => r.headerMissing.length > 0).length;

/** A figure now against the same number of days before it: the signed change and which way is better. */
export type Delta = { change: number; better: boolean | null };

const BETTER_WHEN_HIGHER: Record<keyof AuditPackFigures, boolean> = {
  pmCompliance: true,
  breakdowns: false,
  mttr: false,
  mtbf: true,
  availability: true,
};

export function deltaOf(
  key: keyof AuditPackFigures,
  now: AuditPackFigures,
  before: AuditPackFigures,
): Delta | null {
  const a = now[key];
  const b = before[key];
  if (a === null || b === null) return null;
  const change = Math.round((a - b) * 100) / 100;
  if (change === 0) return { change, better: null };
  return { change, better: change > 0 === BETTER_WHEN_HIGHER[key] };
}

/** The five headline figures, each with the unit it prints in, the icon it wears and the screen that explains it. */
const FIGURE_KEYS = [
  { key: 'pmCompliance', unit: '%', icon: 'check', screen: 'pm-calendar' },
  { key: 'breakdowns', unit: '', icon: 'problems', screen: 'a1-bd-pm' },
  { key: 'mttr', unit: '', icon: 'reliability', screen: 'a3-mttr-mtbf' },
  { key: 'mtbf', unit: '', icon: 'reliability', screen: 'a3-mttr-mtbf' },
  { key: 'availability', unit: '%', icon: 'machines', screen: 'a3-mttr-mtbf' },
] as const satisfies readonly {
  key: keyof AuditPackFigures;
  unit: string;
  icon: KpiData['icon'];
  screen: string;
}[];

/** The platform's own KPI cards for the five figures; each opens the screen that explains it. */
export function figureCards(
  s: AuditPackSummary,
  t: Translate,
  _days?: number,
): { kpi: KpiData; n: number }[] {
  return FIGURE_KEYS.map(({ key, unit, icon, screen }) => {
    const v = s.figures[key];
    const d = deltaOf(key, s.figures, s.previousFigures);
    const text =
      d === null
        ? ''
        : d.better === null
          ? t('auditpack.delta.same')
          : t(d.better ? 'auditpack.delta.better' : 'auditpack.delta.worse', {
              n: Math.abs(d.change),
            });
    return {
      n: v ?? 1,
      kpi: {
        id: `audit-pack.${key}`,
        label: t(`auditpack.fig.${key}`),
        icon,
        value: v === null ? t('auditpack.fig.none') : String(v),
        unit: v === null ? undefined : unit,
        delta: {
          text,
          up: (d?.change ?? 0) > 0,
          good: d?.better === true,
          flat: d === null || d.better === null,
        },
        // The heading above the tiles names the period once; each tile's change says only how much.
        period: '',
        meaning: t(`auditpack.fig.${key}.meaning`),
        more: t(`auditpack.fig.${key}.more`),
        link: { href: screenHref(screen), label: t(`auditpack.fig.${key}`) },
      },
    };
  });
}
