/** Team (S10) and the Machines register (S03) as issues-first pages (ADR 0072): Fix first, the one chart, All the numbers. */
export const analyticsV2TeamMachinesEn = {
  // Team (Manpower). The verdict (S10 wireframe): the breakdowns, the people, then the breach counts of Fix first.
  'v2fx.mp.verdict.both':
    '{total} breakdowns handled by {people}. {k} of them did {count} ({pct}), and repairs by {m} of them take twice the team’s time or more.',
  'v2fx.mp.verdict.load':
    '{total} breakdowns handled by {people}. {k} of them did {count} ({pct}).',
  'v2fx.mp.verdict.slow':
    '{total} breakdowns handled by {people}. Repairs by {m} of them take twice the team’s time or more.',
  'v2fx.mp.verdict.none': '{total} breakdowns handled by {people}.',
  'v2fx.mp.people': '{n} people',
  'v2fx.mp.withVendor': '{n} people and {v} vendor team',
  'v2fx.mp.withVendors': '{n} people and {v} vendor teams',
  'v2fx.mp.fixTitle': 'Fix first where the team is stretched or slowed',
  'v2fx.mp.fixSub':
    '{n} of {total} people stand at twice the team figure or more. No plant targets are set yet, so each card is held against the team.',
  'v2fx.mp.allNormal':
    'No one stands at twice the team figure on repair time, breakdowns or support hours.',
  'v2fx.mp.allNumbers': 'All the numbers: every figure, chart and table from this page',
  'v2fx.mp.slow.tag': 'Slow repairs',
  'v2fx.mp.slow.title': 'Repairs that take twice the team’s time or more',
  'v2fx.mp.slow.size': '{value} h',
  'v2fx.mp.slow.sub': '{name} · team {plant} h a repair',
  'v2fx.mp.slow.why':
    '{n} of {total} people average at least twice the team’s {plant} h a repair. Check first whether they get the hardest jobs.',
  'v2fx.mp.slow.action': 'Open {name}',
  'v2fx.mp.load.tag': 'Too few hands',
  'v2fx.mp.load.title': 'Breakdowns resting on few hands',
  'v2fx.mp.load.size': '{value}',
  'v2fx.mp.load.sub': '{name} · team average {plant} a person',
  'v2fx.mp.load.why':
    '{n} of {total} people handled at least twice the average of {plant} breakdowns a person. If one is away, repairs slow down.',
  'v2fx.mp.load.action': 'Open {name}',
  'v2fx.mp.support.tag': 'Hidden load',
  'v2fx.mp.support.title': 'Support work the “Done by” count misses',
  'v2fx.mp.support.size': '{value} h',
  'v2fx.mp.support.sub': '{name} · team average {plant} h supporting',
  'v2fx.mp.support.why':
    '{n} of {total} people spent at least twice the average hours helping on other people’s breakdowns.',
  'v2fx.mp.support.action': 'Open {name}',
  'v2fx.mp.measures': 'Measure',
  'v2fx.mp.person': 'Person',
  'v2fx.mp.measure.done': 'Breakdowns done',
  'v2fx.mp.measure.supported': 'Hours supporting',
  'v2fx.mp.measure.mttr': 'Average repair time (h)',
  'v2fx.mp.measure.pm': 'PM jobs',
  'v2fx.mp.chartSub':
    '{measure} for each of {n} people, most first. People at twice the team figure or more are lit: {lit}.',
  'v2fx.mp.chartAria_one':
    'Bar chart of {measure} for {n} people, most first; the first {lit} is at twice the team figure or more.',
  'v2fx.mp.chartAria_other':
    'Bar chart of {measure} for {n} people, most first; the first {lit} are at twice the team figure or more.',
  'v2fx.mp.notEnough':
    'Fewer than two people are on the Team table, so nobody can be compared with the team yet. Nothing is claimed either way.',
  // Machines register.
  'v2fx.reg.verdict':
    ' {n} of the {measured} measured lose at least twice the fleet’s average breakdown hours.',
  'v2fx.reg.fixTitle': 'Fix first: machines, not categories',
  'v2fx.reg.fixSub':
    'Held against this register’s own machines: {n} of {measured} lose twice the average hours or more. No plant targets are set yet.',
  'v2fx.reg.allNormal':
    'None of the {measured} measured machines loses twice the fleet’s average breakdown hours.',
  'v2fx.reg.allNumbers':
    'All the numbers: every card and table of this register, with the Excel download',
  'v2fx.reg.hours.tag': 'Most hours lost',
  'v2fx.reg.hours.title': 'Machines losing twice the fleet’s average hours or more',
  'v2fx.reg.hours.size': '{total} h',
  'v2fx.reg.hours.sub': 'the top {k} of {n} · fleet average {fleet} h a machine',
  'v2fx.reg.hours.why':
    '{name} lost {hours} h of breakdowns on record, {ratio}× the fleet’s {fleet} h a machine.',
  'v2fx.reg.hours.action': 'Open {name}',
  'v2fx.reg.old.tag': 'Old and losing hours',
  'v2fx.reg.old.title': '{name}: {age} years old, {hours} h of breakdowns',
  'v2fx.reg.old.size': '{hours} h',
  'v2fx.reg.old.sub': '{age} years · fleet average {fleetAge} years',
  'v2fx.reg.old.why_one':
    '{n} machine is at least twice the fleet’s average age and also loses at least twice its average hours. Worth weighing an overhaul or a replacement.',
  'v2fx.reg.old.why_other':
    '{n} machines are at least twice the fleet’s average age and also lose at least twice its average hours. Worth weighing an overhaul or a replacement.',
  'v2fx.reg.old.action': 'Open {name}',
  'v2fx.reg.worst': 'Machines, worst first',
  'v2fx.reg.showAll': 'Show all {n} machines',
  'v2fx.reg.showTop': 'Show the worst {n} only',
  'v2fx.reg.col.machine': 'Machine',
  'v2fx.reg.col.category': 'Category',
  'v2fx.reg.col.cell': 'Cell',
  'v2fx.reg.col.hours': 'BD hours on record',
  'v2fx.reg.col.age': 'Age',
};
