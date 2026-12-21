import { describe, expect, it } from 'vitest';
import type { FiguresReply } from '@uptimo/shared/analytics';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import { cardSection, withYears, type CardSection } from './cards.js';

type Figure = FiguresReply['figures'][number];
const figure = (key: string, value: unknown): Figure => ({
  key,
  screen: 'dashboard',
  owner: 38,
  status: 'ready',
  value: value as Figure['value'],
  drill: { type: 'ticket', ids: ['00000000-0000-4000-8000-000000000001'] },
});

const t = (key: string, values?: Record<string, string | number>) =>
  key === 'v2d.line'
    ? '{cover} · {what}'
    : values
      ? `${key}:${Object.values(values).join('|')}`
      : key;

const reply = (period?: FiguresReply['period']): FiguresReply =>
  ({
    asOf: '2026-12-21',
    profile: {},
    excludedMachines: 0,
    rows: { machines: 1, moves: 0, tickets: 1, tasks: 0, reports: 1, people: 0 },
    figures: [
      figure('dashboard.total-breakdowns', 21),
      figure('dashboard.fleet-availability', 99.7),
      figure('dashboard.breakdown-free', { runningClean: 12, inService: 27 }),
    ],
    ...(period ? { period } : {}),
  }) as FiguresReply;

describe("Today with a year picked (Bhaven's review row 17)", () => {
  it('a to-date card says the span it covers, and a closed year shows no 30-day change', () => {
    const now = reply({ from: '2025-01-01', to: '2025-12-31' });
    const before = reply({ from: '2025-01-01', to: '2025-12-31' });
    const section = cardSection('running', { reply: now, prior: before }, t)!;
    const total = section.kpis.find((k) => k.id === 'dashboard.total-breakdowns')!;
    expect(total.meaning).toContain('review.today.span:01-Jan-2025|31-Dec-2025');
    expect(total.meaning).not.toContain('v2d.cover.log');
    expect(total.delta?.text).toBe('');
    expect(total.period).toBe('');
    expect(section.sub).toContain('review.today.span.sub');
  });

  it('the default read keeps its words', () => {
    const section = cardSection('running', { reply: reply() }, t)!;
    const total = section.kpis.find((k) => k.id === 'dashboard.total-breakdowns')!;
    expect(total.meaning).toContain('v2d.cover.log');
    expect(section.sub).toBe('v2d.section.running.sub');
  });

  it('the breakdown-free card stays one card when the years go into its link', () => {
    const lead: KpiData = {
      delta: { text: '', up: false, good: true, flat: true },
      period: '',
      id: 'dashboard.breakdown-free',
      label: 'free',
      value: '12 of 27',
      icon: 'machines',
      meaning: '',
      more: '',
      link: { href: '/analytics/today/drill/free', label: 'open' },
    };
    const band = { kpi: lead } as unknown as NonNullable<CardSection['band']>;
    const section = withYears(
      { id: 'free', title: '', sub: '', hero: true, kpis: [lead], band },
      '2025',
    );
    expect(section.kpis.filter((kpi) => kpi !== section.band?.kpi)).toHaveLength(0);
    expect(section.band?.kpi.link?.href).toBe('/analytics/today/drill/free?years=2025');
  });
});
