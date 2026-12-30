import type {
  DowntimeSplit,
  FailureModes,
  FirstFix,
  HandoverCost,
  ResponseHours,
  WaitsInsight,
} from '@uptimo/domain/insights';
import { fill } from '../../../i18n/fill.js';
import { formatMinutes } from '../../../ui/v2/format.js';
import { machineChip, type Translate } from '../figures/read.js';
import {
  chip,
  columns,
  day,
  finding,
  hours,
  maybe,
  num,
  pct,
  quiet,
  text,
  thin,
  type InsightBlock,
} from './block.js';
import { grouped } from '../grouped.js';

/** The Breakdown explorer's insights (ADR 0077): 1, 2, 3, 4, 8 and 12. Pure: an insight and words in, a block out. */

const PARTS = ['response', 'waiting', 'vendor', 'handover', 'repair'] as const;

/** Insight 1: where the downtime went, waiting against working. */
export function downtimeSplitBlock(s: DowntimeSplit, t: Translate): InsightBlock {
  if (!s.basis.enough) return thin('downtime-split', s.basis, t);
  if (s.plant.totalHours <= 0) return quiet('downtime-split', t);
  const part = s.leadingWait?.part ?? 'repair';
  const share = s.leadingWait?.share ?? s.shares.repair;
  return finding('downtime-split', t, {
    title: fill(t('v2in.downtime-split.title'), {
      part: t(`v2in.part.${part}`),
      share: pct(share),
    }),
    sentence: fill(t('v2in.downtime-split.sentence'), {
      total: hours(s.plant.totalHours),
      tickets: grouped(s.plant.tickets),
      repair: pct(s.shares.repair),
      waiting: pct(1 - s.shares.repair),
    }),
    columns: [
      ...columns(t, ['v2in.col.machine', 'v2in.col.breakdowns#']),
      ...PARTS.map((p) => ({ label: t(`v2in.part.${p}`), numeric: true })),
      ...columns(t, ['v2in.col.hoursDown#']),
    ],
    rows: s.byMachine.map((row) => [
      chip(machineChip(row.label)),
      num(row.tickets),
      ...PARTS.map((p) => num(row.hours[p])),
      num(row.totalHours),
    ]),
  });
}

/** Insight 2: waits for spares, tools, approval and vendors. */
export function waitsBlock(w: WaitsInsight, t: Translate): InsightBlock {
  if (!w.basis.enough) return thin('waits', w.basis, t);
  const top = w.byReason[0];
  if (w.totalHours <= 0 || !top) return quiet('waits', t);
  const group = (kind: 'reason' | 'part' | 'vendor') => t(`v2in.waits.${kind}`);
  const rows = [
    ...w.byReason.map((g) => ({ kind: group('reason'), g })),
    ...w.byPart.map((g) => ({ kind: group('part'), g })),
    ...w.byVendor.map((g) => ({ kind: group('vendor'), g })),
  ];
  return finding('waits', t, {
    title: fill(t('v2in.waits.title'), { hours: hours(w.totalHours) }),
    sentence: fill(t('v2in.waits.sentence'), {
      label: top.label,
      hours: hours(top.hours),
      waits: grouped(top.waits),
    }),
    columns: columns(t, ['v2in.col.kind', 'v2in.col.what', 'v2in.col.waits#', 'v2in.col.hours#']),
    rows: rows.map(({ kind, g }) => [text(kind), text(g.label), num(g.waits), num(g.hours)]),
    chips: (['reason', 'part', 'vendor'] as const).map((k) => ({
      key: group(k),
      label: group(k),
      column: 0,
    })),
  });
}

/** Insight 3: first-time fix, and the fixes that came back. */
export function firstFixBlock(f: FirstFix, t: Translate): InsightBlock {
  if (!f.basis.enough) return thin('first-fix', f.basis, t);
  // Enough fixes, but none is 30 days old yet: say so, without a row count that reads as too few.
  if (f.heldRate30 === null) return quiet('first-fix', t, {}, 'young');
  if (f.bounces.length === 0) return quiet('first-fix', t, { fixes: f.fixes30 });
  return finding('first-fix', t, {
    title: fill(t('v2in.first-fix.title'), {
      held: pct(f.heldRate30),
      bounced: grouped(f.bounced30),
    }),
    sentence: fill(t('v2in.first-fix.sentence'), {
      bounced: grouped(f.bounced7),
      fixes: grouped(f.fixes7),
    }),
    columns: columns(t, [
      'v2in.col.machine',
      'v2in.col.fault',
      'v2in.col.fixedOn',
      'v2in.col.backOn',
      'v2in.col.days#',
      'v2in.col.hoursDown#',
    ]),
    rows: f.bounces.map((b) => [
      chip(machineChip(b.machineCode)),
      text(b.fault),
      day(b.firstDate),
      day(b.repeatDate),
      num(b.days),
      num(b.repeatDowntimeHours),
    ]),
  });
}

const band = (i: number) => {
  const two = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
  return `${two(i * 2)}–${two(i * 2 + 2)}`;
};

/** Insight 4: response time by hour of the day, weekday and shift. */
export function responseHoursBlock(r: ResponseHours, t: Translate): InsightBlock {
  if (!r.basis.enough || r.plant.medianMin === null) return thin('response-hours', r.basis, t);
  const median = formatMinutes(r.plant.medianMin);
  if (!r.slowest) return quiet('response-hours', t, { median });
  const kind = (k: 'hour' | 'weekday' | 'shift') => t(`v2in.response-hours.${k}`);
  const row = (k: string, label: string, cell: { rows: number; medianMin: number | null }) => [
    text(k),
    text(label),
    num(cell.rows),
    maybe(cell.medianMin, formatMinutes),
  ];
  return finding('response-hours', t, {
    title: fill(t('v2in.response-hours.title'), {
      band: band(r.slowest.band),
      times: r.slowest.times,
    }),
    sentence: fill(t('v2in.response-hours.sentence'), {
      slow: formatMinutes(r.slowest.medianMin),
      median,
    }),
    columns: columns(t, [
      'v2in.col.kind',
      'v2in.col.when',
      'v2in.col.breakdowns#',
      'v2in.col.medianResponse#',
    ]),
    rows: [
      ...r.byBand.map((cell, i) => row(kind('hour'), band(i), cell)),
      ...r.byWeekday.map((cell, i) => row(kind('weekday'), t(`v2in.weekday.${i}`), cell)),
      ...r.byShift.map((cell) => row(kind('shift'), cell.shift, cell)),
    ],
    chips: (['hour', 'weekday', 'shift'] as const).map((k) => ({
      key: kind(k),
      label: kind(k),
      column: 0,
    })),
  });
}

/** Insight 8: which parts fail, how, why, and how long they last. */
export function failureModesBlock(m: FailureModes, t: Translate): InsightBlock {
  if (!m.basis.enough) return thin('failure-modes', m.basis, t);
  const top = m.components[0];
  if (!top) return quiet('failure-modes', t);
  const dash = t('v2m.none');
  return finding('failure-modes', t, {
    title: fill(t('v2in.failure-modes.title'), {
      component: top.component,
      failures: grouped(top.failures),
      machines: grouped(top.machines),
    }),
    // "Most often —, caused by —." read as broken words: with no mode or cause on record, only the count is said.
    sentence:
      top.topMode || top.topCause
        ? fill(t('v2in.failure-modes.sentence'), {
            mode: top.topMode ?? dash,
            cause: top.topCause ?? dash,
            coded: grouped(m.coded),
          })
        : fill(t('v2in.failure-modes.coded'), { coded: grouped(m.coded) }),
    columns: columns(t, [
      'v2in.col.component',
      'v2in.col.failures#',
      'v2in.col.machines#',
      'v2in.col.hoursDown#',
      'v2in.col.mode',
      'v2in.col.cause',
      'v2in.col.lifeDays#',
    ]),
    rows: m.components.map((c) => [
      text(c.component),
      num(c.failures),
      num(c.machines),
      num(c.downtimeHours),
      text(c.topMode ?? dash),
      text(c.topCause ?? dash),
      maybe(c.medianLifeDays),
    ]),
  });
}

/** Insight 12: what a shift handover costs a breakdown. */
export function handoverBlock(h: HandoverCost, t: Translate): InsightBlock {
  if (!h.basis.enough) return thin('handover', h.basis, t);
  if (h.crossed === 0) return quiet('handover', t);
  const crossed = h.medianCrossedHours;
  const stayed = h.medianStayedHours;
  return finding('handover', t, {
    title:
      crossed !== null && stayed !== null
        ? fill(t('v2in.handover.title'), { crossed: hours(crossed), stayed: hours(stayed) })
        : fill(t('v2in.handover.titleCount'), { n: h.crossed }),
    sentence: fill(t('v2in.handover.sentence'), {
      n: grouped(h.crossed),
      wait: hours(h.handoverWaitHours),
    }),
    columns: columns(t, ['v2in.col.group', 'v2in.col.breakdowns#', 'v2in.col.medianHours#']),
    rows: [
      [text(t('v2in.handover.crossed')), num(h.crossed), maybe(crossed)],
      [text(t('v2in.handover.stayed')), num(h.stayed), maybe(stayed)],
    ],
  });
}
