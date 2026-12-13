import type {
  ChangeVerdict,
  CoverClaims,
  PmDrift,
  ReliabilityAdvice,
} from '@uptimo/domain/insights';
import { fill } from '../../../i18n/fill.js';
import { exact, rupees } from '../../../ui/v2/format.js';
import { machineChip, type Translate } from '../figures/read.js';
import {
  chip,
  columns,
  day,
  finding,
  maybe,
  num,
  quiet,
  text,
  thin,
  type InsightBlock,
} from './block.js';

/** The Machines register's insights (ADR 0077): 5, 10, 11 and 9. Pure: an insight and words in, a block out. */

/** A machine's code from its id; null when the plant's list does not know it, and then the row is left out. */
export type CodeOf = (machineId: string) => string | null;

/** Insight 5: plain advice from each machine's reliability fit. */
export function reliabilityBlock(
  advice: Record<string, ReliabilityAdvice>,
  codeOf: CodeOf,
  t: Translate,
): InsightBlock {
  // A machine whose code the plant's list does not hold is left out: an engine id never reaches the screen.
  const rows = Object.values(advice).flatMap((a) => {
    const code = codeOf(a.machineId);
    return code === null ? [] : [{ a, code }];
  });
  if (rows.length === 0) return quiet('reliability-advice', t);
  const count = (p: ReliabilityAdvice['pattern']) => rows.filter((r) => r.a.pattern === p).length;
  rows.sort((x, y) => x.a.meanDays - y.a.meanDays || x.code.localeCompare(y.code));
  return finding('reliability-advice', t, {
    title: fill(t('v2in.reliability-advice.title'), {
      n: rows.length,
      wear: count('wear-out'),
      random: count('random'),
      early: count('early-life'),
    }),
    sentence: t('v2in.reliability-advice.sentence'),
    columns: columns(t, [
      'v2in.col.machine',
      'v2in.col.pattern',
      'v2in.col.meanDays#',
      'v2in.col.pmNow#',
      'v2in.col.pmSuggested#',
      'v2in.col.trend',
      'v2in.col.advice',
    ]),
    rows: rows.map(({ a, code }) => [
      chip(machineChip(code)),
      text(t(`v2in.pattern.${a.pattern}`)),
      num(Math.round(a.meanDays)),
      maybe(a.currentPmDays),
      maybe(a.suggestedPmDays === null ? null : Math.max(1, Math.floor(a.suggestedPmDays))),
      text(t(`v2in.trend.${a.trend}`)),
      text(a.sentence),
    ]),
  });
}

/** Insight 10: did a recorded change on a machine work, against machines like it. */
export function changesBlock(changes: readonly ChangeVerdict[], t: Translate): InsightBlock {
  if (changes.length === 0) return quiet('changes', t);
  const count = (v: ChangeVerdict['verdict']) => changes.filter((c) => c.verdict === v).length;
  return finding('changes', t, {
    title: fill(t('v2in.changes.title'), { worked: count('worked'), n: changes.length }),
    sentence: fill(t('v2in.changes.sentence'), {
      worse: count('worse'),
      early: count('too-early'),
    }),
    columns: columns(t, [
      'v2in.col.machine',
      'v2in.col.change',
      'v2in.col.changedOn',
      'v2in.col.before30#',
      'v2in.col.after30#',
      'v2in.col.groupAfter30#',
      'v2in.col.verdict',
    ]),
    rows: changes.map((c) => [
      chip(machineChip(c.machineCode)),
      text(c.what),
      day(c.changedOn),
      num(c.target.beforePer30),
      num(c.target.afterPer30),
      c.control.basis === 'none' ? maybe(null) : num(c.control.afterPer30),
      text(t(`v2in.verdict.${c.verdict}`)),
    ]),
    chips: [],
  });
}

/** Insight 11: repairs made while the machine was under warranty or AMC, still to claim. */
export function coverClaimsBlock(c: CoverClaims, t: Translate): InsightBlock {
  if (!c.basis.enough) return thin('cover-claims', c.basis, t);
  if (c.claims.length === 0) return quiet('cover-claims', t);
  // Rupees only when the server sent them (heads and admin): a null total means this reader may not see money.
  const money = c.totalCost !== null;
  const dash = t('v2m.none');
  // The domain buckets unnamed vendors as 'Vendor not named'; only named vendors can be claimed from.
  const vendors = new Set(c.claims.flatMap((claim) => (claim.vendor ? [claim.vendor] : []))).size;
  return finding('cover-claims', t, {
    title: fill(t('v2in.cover-claims.title'), { n: c.claims.length }),
    sentence: money
      ? fill(t('v2in.cover-claims.sentenceMoney'), {
          money: rupees(c.totalCost ?? 0),
          vendors,
        })
      : fill(t('v2in.cover-claims.sentence'), { vendors }),
    columns: columns(t, [
      'v2in.col.machine',
      'v2in.col.date',
      'v2in.col.spare',
      'v2in.col.cover',
      'v2in.col.vendor',
      'v2in.col.coverEnds',
      ...(money ? ['v2in.col.cost#'] : []),
    ]),
    rows: c.claims.map((claim) => [
      chip(machineChip(claim.machineCode)),
      day(claim.date),
      text(claim.spare ?? dash),
      text(t(`v2in.cover.${claim.coverKind}`)),
      text(claim.vendor ?? dash),
      claim.coverEnds === null ? text(dash) : day(claim.coverEnds),
      ...(money ? [maybe(claim.cost, rupees)] : []),
    ]),
  });
}

/** Insight 9: PM readings drifting out of their own band. */
export function pmDriftBlock(d: PmDrift, t: Translate): InsightBlock {
  if (!d.basis.enough) return thin('pm-drift', d.basis, t);
  const first = d.flagged[0];
  if (!first) return quiet('pm-drift', t, { series: d.series.length });
  const flagOf = (s: PmDrift['flagged'][number]) =>
    s.flag === 'trend' ? t(`v2in.drift.trend-${s.direction ?? 'up'}`) : t('v2in.drift.outside');
  return finding('pm-drift', t, {
    title: fill(t('v2in.pm-drift.title'), { n: d.flagged.length }),
    sentence: fill(t('v2in.pm-drift.sentence'), {
      code: first.machineCode,
      label: first.label,
      flag: flagOf(first),
    }),
    columns: columns(t, [
      'v2in.col.machine',
      'v2in.col.reading',
      'v2in.col.readings#',
      'v2in.col.latest#',
      'v2in.col.band',
      'v2in.col.flag',
    ]),
    rows: d.flagged.map((s) => {
      const latest = s.points.at(-1)?.value ?? null;
      return [
        chip(machineChip(s.machineCode)),
        text(s.unit ? `${s.label} (${s.unit})` : s.label),
        num(s.readings),
        maybe(latest, (v) => exact(v)),
        text(s.band ? `${exact(s.band.low)}–${exact(s.band.high)}` : t('v2m.none')),
        text(flagOf(s)),
      ];
    }),
  });
}
