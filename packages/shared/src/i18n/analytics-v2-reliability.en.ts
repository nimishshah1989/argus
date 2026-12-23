/**
 * The words of the v2 Reliability screens (BD % and PM split, Category and cell, MTTR and MTBF, Manpower, Why-Why)
 * that are not the engine's own printed text. `{name}` is filled by the screen (`fill`), not by i18next. Gujarati is a
 * blank placeholder until the translation sweep; there is no Hindi catalogue yet.
 */
export const analyticsV2ReliabilityEn = {
  // Shared by every printed page.
  'v2r.noFigures': 'The engine printed no figures for this page.',
  'v2r.cell': 'Cell {n}',
  'v2r.search': 'Search this table',
  'v2r.chart.sub': '{series} by {axis}',
  'v2r.chart.aria': '{title}. {series}, {n} points by {axis}.',
  'v2r.pair.title': '{title} · {measure}',
  'v2r.pair.count': '# Breakdowns',
  'v2r.pair.jobs': '# PM jobs',
  'v2r.pair.hours': 'PM hours',
  // BD % and PM split.
  'v2r.bd.title': 'BD % and PM split',
  'v2r.bd.source':
    'Source: breakdown and PM entries of the production machines, against their available hours. Records to {date}.',
  'v2r.bd.headline':
    'Breakdowns took {bd} ({bdSub}) and PM took {pm} ({pmSub}). Fleet availability is {availability}.',
  'v2r.bd.availability': 'Availability: {sub}.',
  // What the platform explains under its A1, A2 and A3 charts and tables (its own words, kept).
  'v2r.note.bd.cell':
    'Available hours count each machine only for the time it was in the cell (the cell move log is applied), so a machine that moved is shared between its cells. “Machines” is today’s count. Machines with no cell, or a cell not in Settings, appear under “No cell”.',
  'v2r.note.bd.trend': 'Plant-level BD hours against PM hours across the year.',
  'v2r.note.bd.share':
    'BD % and PM % are each a share of that month’s available hours (annual ÷ 12 per machine, counted from the purchase date). Quarterly columns average the 3 months of the quarter, skipping months with no available hours. Year is the whole-year figure, the same as the By Cell table.',
  'v2r.note.bd.hours':
    'Each cell shows hours, and that cell-month’s share of the year’s total BD hours.',
  'v2r.note.cc.catAvgHrs':
    'Category BD hours ÷ machines in the category. A fair comparison between big and small groups.',
  'v2r.note.cc.catAvgCount': 'Category breakdowns ÷ machines in the category.',
  'v2r.note.cc.cellAvgHrs': 'Cell BD hours ÷ machines currently in the cell.',
  'v2r.note.cc.cellAvgCount': 'Cell breakdowns ÷ machines currently in the cell.',
  'v2r.note.mm.cell':
    'Monthly available hours are the annual figure ÷ 12 (assumes an even spread across months; the month still running counts only its days so far). This is a simplifying assumption, not a day-count-adjusted figure. Total is the whole-year figure on the same basis as the By Cell and By Age Band tables: MTTR = BD hours ÷ breakdowns; MTBF = (annual available hours − BD hours) ÷ breakdowns. A machine that moved cells counts in each cell only for the time it was there.',
  'v2r.note.mm.age':
    'The same monthly-availability assumption as above (annual ÷ 12). Quarterly columns average the 3 months of the quarter, skipping any with no entries. Total is the whole-year figure, on the same basis as the By Age Band table.',
  'v2r.bd.worst':
    '{cell} loses the most: {total} of its available hours (breakdowns {bd}, PM {pm}).',
  // Category and cell.
  'v2r.cc.title': 'Category and cell',
  'v2r.cc.source':
    'Source: the breakdown log, production machines, PM left out. Records to {date}.',
  'v2r.cc.headline': '{name} has the most breakdown hours: {hours} hrs, {share} of the total.',
  'v2r.cc.cell':
    '{cell} has the most breakdown hours of any cell: {hours} hrs, {share} of the total.',
  'v2r.cc.perMachine': '{name} loses the most per machine: {hours} hrs each.',
  // MTTR and MTBF.
  'v2r.mm.title': 'MTTR and MTBF',
  'v2r.mm.source':
    'Source: the breakdown log, production machines, PM left out. Records to {date}.',
  'v2r.mm.headline':
    'A breakdown takes {mttr} hrs to fix on average, and a machine runs {mtbf} hrs between breakdowns.',
  'v2r.mm.slowest':
    '{cell} is the slowest to fix: {mttr} hrs a breakdown, with {mtbf} hrs between breakdowns.',
  // Breakdown explorer (ADR 0072, wireframe S09): MTTR and MTBF with BD % and PM, Category and cell and Shift KPIs.
  'v2r.ex.source':
    'Source: the breakdown and PM entries of the production machines, by category, cell, age band, machine and shift. Records to {date}.',
  'v2r.ex.verdict.peers': '{name} is the outlier: its {measure} is {ratio} the plant figure.',
  'v2r.ex.verdict.trend':
    '{name} is getting worse: its {measure} in {month} is past each of the three months before.',
  'v2r.ex.hrs': '{value} h',
  'v2r.ex.measure.hours': 'BD hours',
  'v2r.ex.measure.count': 'Breakdowns',
  'v2r.ex.measure.mttr': 'MTTR',
  'v2r.ex.measure.mtbf': 'MTBF',
  'v2r.ex.measure.bd': 'BD %',
  'v2r.ex.measure.pm': 'PM %',
  'v2r.ex.group.category': 'Category',
  'v2r.ex.group.cell': 'Cell',
  'v2r.ex.group.age': 'Age band',
  'v2r.ex.group.machine': 'Machine',
  'v2r.ex.group.shift': 'Shift',
  'v2r.ex.view.rank': 'Ranking',
  'v2r.ex.view.month': 'By month',
  'v2r.ex.show': 'Show',
  'v2r.ex.by': 'by',
  'v2r.ex.viewLabel': 'Ranking or by month',
  'v2r.ex.chart.title': '{measure} by {group}',
  'v2r.ex.chart.worst': 'Worst first; the Fix-first items are lit, the rest grey.',
  'v2r.ex.chart.plant': 'Plant figure: {plant}.',
  'v2r.ex.chart.top': 'The {n} worst of {total}; every one is in All the numbers.',
  'v2r.ex.chart.month':
    '{measure} by month: one row each, one column a month; a dash is a month with nothing in it.',
  'v2r.ex.fix.title': 'Fix first',
  'v2r.ex.fix.head': '{n} past their own trend or 2× the plant · everything else within range',
  'v2r.ex.fix.normal':
    'No cell, category, age band or shift is worse than its last three months or 2× the plant. Everything is within range.',
  'v2r.ex.fix.tag.mttr': 'Slow repairs',
  'v2r.ex.fix.tag.mtbf': 'Fails often',
  'v2r.ex.fix.tag.bd': 'Breakdown share',
  'v2r.ex.fix.title.mttr.peers': '{name} is slow to repair',
  'v2r.ex.fix.title.mttr.trend': '{name} repairs are getting slower',
  'v2r.ex.fix.title.mtbf.peers': '{name} fails often',
  'v2r.ex.fix.title.mtbf.trend': '{name} is failing more often',
  'v2r.ex.fix.title.bd.peers': '{name} has an outsized share of breakdown time',
  'v2r.ex.fix.title.bd.trend': '{name}’s breakdown share is growing',
  'v2r.ex.fix.sub.peers': '{measure} · plant {base}',
  'v2r.ex.fix.sub.trend': '{measure} in {month} · worst of the 3 months before {base}',
  'v2r.ex.fix.why.peers': '{ratio}× the plant figure. {hours} breakdown hours so far this year.',
  'v2r.ex.fix.why.trend':
    'Worse than each of the three months before. {hours} breakdown hours so far this year.',
  'v2r.ex.fix.openCell': 'Open {name}',
  'v2r.ex.fix.machines': 'See every machine’s {measure}',
  'v2r.ex.all':
    'All the numbers · every table and chart of the four pages, searchable and sortable',
  'v2r.ex.charts': 'Charts · {n}',
  'v2r.ex.rows': '{title} · {n} rows',
  // Manpower.
  'v2r.mp.title': 'Manpower',
  'v2r.mp.source':
    'Source: the breakdown reports and the people who did them, PM kept apart. Records to {date}.',
  'v2r.mp.headline': '{person} handled the most breakdowns: {count} of {total} ({share}).',
  'v2r.mp.byCategory': 'Breakdowns handled by category',
  'v2r.mp.hours': '{person} put in the most hours on breakdowns: {hours} hrs.',
  'v2r.mp.team': '{n} team members tracked ({sub}), {hours} breakdown hours in all.',
  // Why-Why.
  'v2r.ww.title': 'Why-Why',
  'v2r.ww.source':
    'Source: closed breakdowns over the Why-Why limit set in Settings. Records to {date}.',
  'v2r.ww.tableTitle': 'Breakdowns that ran past the Why-Why limit',
  'v2r.ww.headline':
    '{n} breakdowns ran past the Why-Why limit: {done} have a Why-Why, {todo} are waiting.',
  'v2r.ww.none':
    'No breakdown in this period ran longer than the Why-Why limit of {hours} hours, so none is waiting for a Why-Why. The limit is set in Settings.',
  'v2r.ww.noneNoLimit':
    'No breakdown in this period ran longer than the Why-Why limit set in Settings, so none is waiting for a Why-Why.',
  'v2r.ww.worst': 'The longest was {machine} on {date}, {hours} hrs down. {problem}',
  'v2r.ww.down': 'Down',
  'v2r.ww.status': 'Status',
  'v2r.ww.todo': 'Not started',
  'v2r.ww.done': 'Completed',
};
