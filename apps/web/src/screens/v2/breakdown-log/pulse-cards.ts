import type { Translate } from '../figures/read.js';
import type { MixedSpec } from '../../../ui/chart/chart-spec.js';
import { formatMinutes } from '../../../ui/v2/format.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import { grouped } from '../grouped.js';
import { shortDate } from '../printed-page/printed.js';
import { printedDay, type LogPulse, type PulseDay } from './pulse.js';

/** Hours lost as time: minutes under an hour, "5 h 38 min" under a day, whole hours past it ("51 h", never "2 d 3 h"). */
export const hoursText = (hours: number) =>
  hours >= 24 ? `${grouped(Math.round(hours))} h` : formatMinutes(hours * 60);
const one = (value: number) => (Math.round(value * 10) / 10).toString();
const dayLabel = (day: number) => shortDate(printedDay(day));
/** `14-Dec` for the chart's axis: the year is in the card's title range, not on every bar. */
const axisLabel = (day: number) => dayLabel(day).slice(0, 6);

/** A change against a yardstick, more being worse: up and red when it grew, flat when it did not move. */
function deltaOf(now: number, then: number, text: string): KpiData['delta'] {
  const flat = Math.abs(now - then) < 0.05;
  return { text, up: now > then, good: now <= then, ...(flat ? { flat: true } : {}) };
}

type TileSpec = Pick<KpiData, 'id' | 'label' | 'value' | 'delta' | 'meaning'> & { trend: number[] };

function tile({ id, label, value, delta, meaning, trend }: TileSpec): KpiData {
  return {
    id,
    label,
    icon: id.includes('hours') ? 'clock' : 'alert',
    value,
    delta,
    period: '',
    meaning,
    more: meaning,
    trend,
    tone: 'loss',
  };
}

/** The four tiles: the last day and the last week, each against the plant's own normal. */
export function pulseTiles(p: LogPulse, t: Translate): KpiData[] {
  const day = dayLabel(p.last.day);
  const recent = p.days.slice(-14);
  const vsAvg = (now: number, avg: number, shown: string) =>
    deltaOf(
      now,
      avg,
      Math.abs(now - avg) < 0.05
        ? t('logPulse.sameAsAverage')
        : t('logPulse.vsAverage', { value: shown }),
    );
  return [
    tile({
      id: 'last-count',
      label: t('logPulse.lastDay', { day }),
      value: String(p.last.count),
      delta: vsAvg(p.last.count, p.average.count, one(p.average.count)),
      meaning: t('logPulse.meaningDay'),
      trend: recent.map((d) => d.count),
    }),
    tile({
      id: 'last-hours',
      label: t('logPulse.lastDayHours', { day }),
      value: hoursText(p.last.hours),
      delta: vsAvg(p.last.hours, p.average.hours, hoursText(p.average.hours)),
      meaning: t('logPulse.meaningDay'),
      trend: recent.map((d) => d.hours),
    }),
    tile({
      id: 'week-count',
      label: t('logPulse.week'),
      value: String(p.week.count),
      delta: deltaOf(
        p.week.count,
        p.prevWeek.count,
        t('logPulse.vsPrevWeek', { value: p.prevWeek.count }),
      ),
      meaning: t('logPulse.meaningWeek'),
      trend: p.days.map((d) => d.count),
    }),
    tile({
      id: 'week-hours',
      label: t('logPulse.weekHours'),
      value: hoursText(p.week.hours),
      delta: deltaOf(
        p.week.hours,
        p.prevWeek.hours,
        t('logPulse.vsPrevWeek', { value: hoursText(p.prevWeek.hours) }),
      ),
      meaning: t('logPulse.meaningWeek'),
      trend: p.days.map((d) => d.hours),
    }),
  ];
}

/** Bhavin's daily combo (catalogue 9, 22): breakdowns a day as bars, the hours lost as a line on the right axis. */
export function pulseCombo(days: readonly PulseDay[], t: Translate): MixedSpec {
  return {
    kind: 'mixed',
    title: t('logPulse.combo.title'),
    categoryLabel: t('logPulse.combo.day'),
    categories: days.map((d) => axisLabel(d.day)),
    bars: [{ name: t('logPulse.combo.count'), meaning: 'loss', values: days.map((d) => d.count) }],
    line: {
      name: t('logPulse.combo.hours'),
      values: days.map((d) => Math.round(d.hours * 10) / 10),
    },
    legend: true,
  };
}

/** One of the old dashboard's totals: a plain figure with what it counts, no yardstick. */
function total(id: string, label: string, value: string, meaning: string): KpiData {
  const none = { text: '', up: false, good: true, flat: true };
  return tile({ id, label, value, delta: none, meaning, trend: [] });
}

/**
 * Bhaven's review row 52 (ADR 0213): the old platform's three cards, as its dashboard defined them. Total breakdowns
 * (planned work out, NO DT in), total downtime (NO DT at zero), and the hours NO DT entries recorded.
 */
export function totalTiles(p: LogPulse, t: Translate): KpiData[] {
  const { count, hours, noDtHours, noDtCount } = p.totals;
  return [
    total(
      'total-count',
      t('bdReview.cards.count'),
      grouped(count),
      t('bdReview.cards.countMeaning'),
    ),
    total(
      'total-hours',
      t('bdReview.cards.hours'),
      hoursText(hours),
      t('bdReview.cards.hoursMeaning'),
    ),
    total(
      'total-nodt-hours',
      t('bdReview.cards.noDt'),
      hoursText(noDtHours),
      t('bdReview.cards.noDtMeaning', { count: noDtCount }),
    ),
  ];
}

/** The pulse's cards as the page draws them: the three totals and the combo, with its line and its sentence aloud. */
export function pulseCards(p: LogPulse, t: Translate) {
  return {
    tiles: totalTiles(p, t),
    chart: {
      spec: pulseCombo(p.days, t),
      sub: t('logPulse.combo.sub'),
      aria: t('logPulse.combo.aria'),
    },
  };
}
