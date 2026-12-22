import type { DemoModel } from './fixture-model.js';
import { plantCells } from './fixture-plant.js';
import { chip, glue, pt, pts } from './fixture-text.js';
import { KPIS, TREND } from './fixture-trend.js';
import { dashboardWords } from './fixture-words.js';

/**
 * The Dashboard's invented gallery data, from the approved mock (docs/design/v2/dashboard-approved.dc.html). Its
 * figures agree with each other (v2.test checks): the month's 312.4 breakdown hours are the KPI, the Pareto's total
 * and the sum over every machine; "win back" is the four decisions added up.
 */
/** A decision's reasons, and its detail: the same reasons then the extra lines, so each reason is written once. */
const whyThenDetail = (why: string[], more: string[]) => ({
  why: pts(...why),
  detail: pts(...why, ...more),
});

export const dashboardFixture: DemoModel = {
  verdict: {
    context: 'Friday 20-Nov-2026 · whole plant',
    headline: pt('November is !!9.2% worse!! than October. Four decisions win most of it back.'),
    why: pts(
      'Breakdown hours: !!312.4 h!! this month vs **286.0 h** in October',
      '**3 machines** ({{machine:TC-56|TC-56}}, {{machine:VC-94|VC-94}}, {{machine:TC-111|TC-111}}) caused !!31%!! of the hours',
      'Biggest jump: **Cell 8**, !!+14.0 h!!',
      'The 4 decisions below win back ++79.7 h a month++ (++₹ 1.30 lakh a month++, ₹ 15.59 lakh a year)',
    ),
  },
  kpis: KPIS,
  decisions: [
    {
      id: 'axis',
      kind: 'fix',
      kindLabel: 'Fix for good',
      codes: [chip('VC-67'), chip('VC-94'), chip('TC-56')],
      title: 'Stop axis motor and encoder failures',
      keys: [
        { text: '16% of all hours', tone: 'loss' },
        { text: 'Fix exists', tone: 'gain' },
      ],
      ...whyThenDetail(
        [
          '!!478 h!! in **98 breakdowns** on 44 machines',
          'Worst on {{machine:VC-67|VC-67}} (13), {{machine:VC-94|VC-94}} (10), {{machine:TC-56|TC-56}} (5)',
        ],
        [
          'Causes: ~~cable bends~~ and ~~coolant in encoders~~',
          '{{person:arjun-v|Arjun V}} fixed the same fault on {{machine:VC-18|VC-18}}; it has not come back in 5 months',
        ],
      ),
      hours: glue('48.1 h'),
      money: glue('₹ 10.38 lakh a year'),
      days: [2, 5, 11, 14, 19, 25, 27, 33, 36, 41, 47, 50, 55, 58, 63, 66, 72, 75, 81, 86, 89],
      stripLabel: '21 breakdowns in the last 90 days',
      action: 'Assign a root-cause fix',
      doneText: 'Assigned to Arjun V',
      owner: pt('Suggested: {{person:arjun-v|Arjun V}}'),
      decided: false,
    },
    {
      id: 'tmc2',
      kind: 'decide',
      kindLabel: 'Decide',
      codes: [chip('TC-4')],
      title: 'Overhaul or replace the turning centre',
      keys: [
        { text: 'Health 4.1 / 10', tone: 'loss' },
        { text: '2.6× expected loss', tone: 'loss' },
      ],
      ...whyThenDetail(
        [
          'Lost !!308 h!! — a machine its age and type loses about **119 h**',
          '**20 breakdowns** this year, mostly **spindle** and **ball screws**',
        ],
        [
          'Each month waiting costs about !!18.8 h!!',
          'Next step: get an **overhaul quote** and compare with ++replacement++',
        ],
      ),
      hours: glue('18.8 h'),
      money: glue('₹ 4.07 lakh a year'),
      days: [3, 9, 15, 22, 31, 38, 44, 52, 60, 61, 70, 78, 84, 88],
      stripLabel: '14 breakdowns in the last 90 days',
      action: 'Get an overhaul quote',
      doneText: 'Quote requested',
      owner: pt('Owner: not assigned'),
      decided: false,
    },
    {
      id: 'dcmc',
      kind: 'plan',
      kindLabel: 'Plan',
      codes: [chip('VC-35')],
      title: 'Move a warranty PM to keep Cell 3 running',
      keys: [
        { text: '3 PMs on 26-Nov-2026', tone: 'plan' },
        { text: 'Warranty safe', tone: 'gain' },
      ],
      ...whyThenDetail(
        [
          '**3 PM jobs** fall on **26-Nov-2026** in Cell 3',
          'Moving {{machine:VC-35|VC-35}} to **24-Nov-2026** leaves ++2 machines down instead of 3++',
        ],
        ['The ++warranty date still holds++'],
      ),
      hours: glue('7.5 h'),
      money: glue('one shift kept'),
      days: [],
      stripLabel: 'No breakdowns in the last 90 days',
      action: 'Move to 24-Nov-2026',
      doneText: 'Moved to 24-Nov-2026',
      owner: pt('Warranty date holds'),
      decided: false,
    },
    {
      id: 'wj01',
      kind: 'inspect',
      kindLabel: 'Inspect',
      codes: [chip('GRD-127')],
      title: 'Inspect the grinder before December',
      keys: [
        { text: 'Rising', tone: 'risk' },
        { text: '11 in 90 days', tone: 'risk' },
      ],
      ...whyThenDetail(
        [
          'Forecast **5.3 h** next month, worst case !!18 h!!',
          '~~Coolant leakage~~ **20 times** this year',
        ],
        [
          'Last fix: **pump seal** on 13-Oct-2026 — the leaks came back',
          'A PM slot is ++free on 24-Nov-2026++',
        ],
      ),
      hours: glue('5.3 h'),
      money: glue('₹ 1.14 lakh a year'),
      days: [40, 52, 58, 63, 67, 71, 74, 79, 83, 86, 89],
      stripLabel: '11 breakdowns in the last 90 days',
      action: 'Schedule an inspection',
      doneText: 'Inspection on 24-Nov-2026',
      owner: pt('Free slot: 24-Nov-2026'),
      decided: false,
    },
  ],
  cells: plantCells,
  bullets: [
    {
      id: 'b1',
      label: 'Fleet availability',
      shown: '99.36',
      unit: '%',
      value: 99.36,
      target: 99.5,
      lastMonth: 99.18,
      scale: [98.5, 100],
      higherIsBetter: true,
      met: false,
      verdict: 'Below target · better than Oct',
      aria: 'Fleet availability 99.36%, target 99.5%, last month 99.18%',
      why: pts(
        'Target **99.5%**, now **99.36%**: !!0.14 pts short!!',
        'Up ++0.18 pts++ from October',
        'Gap = about !!42 machine-hours!! this month',
      ),
    },
    {
      id: 'b2',
      label: 'Breakdown share',
      shown: '0.51',
      unit: '%',
      value: 0.51,
      target: 0.45,
      lastMonth: 0.57,
      scale: [0, 1],
      higherIsBetter: false,
      met: false,
      verdict: 'Above limit · improving',
      aria: 'Breakdown share 0.51%, limit 0.45%, last month 0.57%',
      why: pts(
        'Limit **0.45%**, now **0.51%**',
        'Down ++0.06 pts++ from October',
        'Cell 8 alone adds !!0.08 pts!!',
      ),
    },
    {
      id: 'b3',
      label: 'Time to repair',
      shown: '3.6',
      unit: ' h',
      value: 3.6,
      target: 3,
      lastMonth: 4,
      scale: [0, 6],
      higherIsBetter: false,
      met: false,
      verdict: '0.6 h slow · faster than Oct',
      aria: 'Time to repair 3.6 h, target 3 h, last month 4 h',
      why: pts(
        'Target **3 h**, now **3.6 h**',
        '++0.4 h faster++ than October',
        'Slowest: ~~waiting for spares~~ on 9 jobs',
      ),
    },
    {
      id: 'b4',
      label: 'Time between failures',
      shown: '212',
      unit: ' h',
      value: 212,
      target: 250,
      lastMonth: 198,
      scale: [0, 300],
      higherIsBetter: true,
      met: false,
      verdict: '38 h short',
      aria: 'Time between failures 212 h, target 250 h, last month 198 h',
      why: pts(
        'Target **250 h**, now **212 h**',
        'Up ++14 h++ from October',
        'Dragged down by {{machine:TC-4|TC-4}} and {{machine:GRD-127|GRD-127}}',
      ),
    },
    {
      id: 'b5',
      label: 'PM done on time',
      shown: '92',
      unit: '%',
      value: 92,
      target: 90,
      lastMonth: 88,
      scale: [70, 100],
      higherIsBetter: true,
      met: true,
      verdict: 'On target',
      aria: 'PM done on time 92%, target 90%, last month 88%',
      why: pts(
        '**11 of 12** PMs done on the day',
        'Up ++4 pts++ from October',
        'Missed: {{machine:VC-31|VC-31}}, spare not in stock',
      ),
    },
  ],
  pareto: {
    bars: [
      { label: 'Axis drives', hours: 78.6, shown: '78.6' },
      { label: 'Coolant', hours: 48.4, shown: '48.4' },
      { label: 'Tool clamp', hours: 39.6, shown: '39.6' },
      { label: 'ATC arm', hours: 30.9, shown: '30.9' },
      { label: 'Spindle', hours: 26.8, shown: '26.8' },
      { label: 'PLC alarm', hours: 24.2, shown: '24.2' },
      { label: 'Conveyor', hours: 19.8, shown: '19.8' },
      { label: 'Other', hours: 44.1, shown: '44.1' },
    ],
    top: 3,
    total: 312.4,
    aria: 'Breakdown hours by problem with running total; the top three problems are 53% of all breakdown hours',
    conclusion: pt('3 problems cause !!~167 h!! of the month’s 312 h'),
    why: pts(
      'These 3 are !!53%!! of this month’s breakdown hours (**166.6 h** of **312.4 h**)',
      'Each has a ++fix that worked before++ on at least one machine',
      'The other 5 together are **145.8 h**, less than these 3',
    ),
  },
  trend: TREND,
  source: 'Figures as of 20-Nov-2026 09:30 IST · source: the Argus breakdown log',
  words: dashboardWords,
};
