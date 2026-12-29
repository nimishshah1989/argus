import type { Coverage, DataHealth, PmEffect } from '@uptimo/domain/insights';
import { fill } from '../../../i18n/fill.js';
import type { Cell } from '../../../ui/v2/domain/engine-table.js';
import { machineChip, type Translate } from '../figures/read.js';
import { personChip } from '../printed-page/printed.js';
import {
  chip,
  columns,
  day,
  finding,
  maybe,
  num,
  pct,
  quiet,
  text,
  thin,
  type InsightBlock,
} from './block.js';

/** Team's insights 6 and 7 and the Data checklist's 13 (ADR 0077). Pure: an insight and words in, a block out. */

/**
 * Insight 6: who knows each machine and category. Coverage only (ADR 0077): the people who have fixed a machine are
 * listed by name, in alphabetical order, with no count beside them, so the block never ranks people.
 */
export function coverageBlock(c: Coverage, t: Translate): InsightBlock {
  if (!c.basis.enough) return thin('coverage', c.basis, t);
  const machines = c.machines.filter((row) => row.risk !== null);
  const categories = c.categories.filter((row) => row.risk !== null);
  if (machines.length + categories.length === 0) return quiet('coverage', t);
  const single = machines.filter((row) => row.risk === 'single').length;
  const none = machines.filter((row) => row.risk === 'none-active').length;
  const kind = (k: 'machine' | 'category') => t(`v2in.coverage.${k}`);
  const people = (row: Coverage['machines'][number]): Cell => {
    const active = row.fixers.filter((f) => f.active).map((f) => f.name);
    const names = [...new Set(active)].sort((a, b) => a.localeCompare(b));
    return names.length === 0
      ? { text: t('v2m.none'), sort: '' }
      : {
          text: names.join(', '),
          sort: names.join(', '),
          chips: names.map(personChip),
          join: ', ',
        };
  };
  const plain = ({ text: words, sort }: Cell): Cell => ({ text: words, sort });
  const row = (k: 'machine' | 'category', r: Coverage['machines'][number]): Cell[] => [
    k === 'machine' ? chip(machineChip(r.label)) : text(r.label),
    text(kind(k)),
    num(r.fixes),
    // A category row opens nothing: its people cell is plain, so the table's row action finds no person chip to open.
    k === 'machine' ? people(r) : plain(people(r)),
    text(t(`v2in.risk.${r.risk ?? 'single'}`)),
  ];
  return finding('coverage', t, {
    title: fill(t('v2in.coverage.title'), { single, none }),
    sentence: fill(t('v2in.coverage.sentence'), { categories: categories.length }),
    columns: columns(t, [
      'v2in.col.what',
      'v2in.col.kind',
      'v2in.col.fixes#',
      'v2in.col.whoKnows',
      'v2in.col.gap',
    ]),
    rows: [...machines.map((r) => row('machine', r)), ...categories.map((r) => row('category', r))],
    chips: (['machine', 'category'] as const).map((k) => ({
      key: kind(k),
      label: kind(k),
      column: 1,
    })),
  });
}

/** Insight 7: did the PM work; breakdowns soon after PM, against chance, and late PM against on-time PM. */
export function pmEffectBlock(p: PmEffect, t: Translate): InsightBlock {
  if (!p.basis.enough || p.observedShare === null || p.expectedShare === null)
    return thin('pm-effect', p.basis, t);
  if (p.afterPm.length === 0) return quiet('pm-effect', t, { jobs: p.pmJobs });
  // One decimal, as a rate reads ("1.2 times"), not the engine's 1.166.
  const per30 = (v: number | null) => (v === null ? t('v2m.none') : v.toFixed(1));
  // With no machine on mostly late PM the comparison has one side: say so rather than "break down — times".
  const oneSided = p.late.breakdownsPer30Days === null;
  return finding('pm-effect', t, {
    title: fill(t('v2in.pm-effect.title'), {
      observed: pct(p.observedShare),
      expected: pct(p.expectedShare),
    }),
    sentence: fill(t(oneSided ? 'v2in.pm-effect.sentenceOnTime' : 'v2in.pm-effect.sentence'), {
      late: per30(p.late.breakdownsPer30Days),
      onTime: per30(p.onTime.breakdownsPer30Days),
    }),
    columns: columns(t, [
      'v2in.col.machine',
      'v2in.col.pmOn',
      'v2in.col.breakdownOn',
      'v2in.col.days#',
    ]),
    rows: p.afterPm.map((a) => [
      chip(machineChip(a.machineCode)),
      day(a.pmDate),
      day(a.breakdownDate),
      num(a.days),
    ]),
  });
}

/** Insight 13: how much of what the other insights read is filled in on live tickets. */
export function dataHealthBlock(h: DataHealth, t: Translate): InsightBlock {
  if (!h.basis.enough) return thin('data-health', h.basis, t);
  const worst = [...h.gaps]
    .filter((g) => g.share !== null && g.missing > 0)
    .sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || a.key.localeCompare(b.key))[0];
  if (!worst) return quiet('data-health', t);
  return finding('data-health', t, {
    title: fill(t('v2in.data-health.title'), {
      share: pct(worst.share ?? 0),
      label: worst.label,
    }),
    sentence: t('v2in.data-health.sentence'),
    columns: columns(t, [
      'v2in.col.field',
      'v2in.col.rows#',
      'v2in.col.missing#',
      'v2in.col.share#',
    ]),
    rows: h.gaps.map((g) => [text(g.label), num(g.rows), num(g.missing), maybe(g.share, pct)]),
  });
}
