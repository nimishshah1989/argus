// Derives the demo company's statistical shape from a real plant's breakdown history and writes ONLY aggregates
// (shares and quantiles) to apps/server/src/seed/demo-shape.json. No row, name, machine code or text is copied.
// Run: node tools/demo-shape-extract.mjs [path to fixtures/answer-key/input.json]
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { Console } from 'node:console';

const input = process.argv[2] ?? 'fixtures/answer-key/input.json';
const data = JSON.parse(readFileSync(input, 'utf8'));
const rows = data.breakdowns;
const round = (n, d = 3) => Number(n.toFixed(d));
const share = (counter, total) =>
  Object.fromEntries(
    [...counter].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, round(v / total, 4)]),
  );
const count = (items) => items.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map());
const quantiles = (values) => {
  const a = [...values].sort((x, y) => x - y);
  return Array.from({ length: 21 }, (_, i) => a[Math.round((i / 20) * (a.length - 1))]);
};
const day = (r) => {
  const [d, m, y] = r.date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const withTime = rows.filter((r) => r.downMin > 0);
const withResp = rows.filter((r) => typeof r.respMin === 'number' && r.respMin >= 0);
const perMachine = [...count(rows.map((r) => r.machineId)).values()].sort((a, b) => b - a);
const top = (f) => perMachine.slice(0, Math.ceil(perMachine.length * f)).reduce((a, b) => a + b, 0);
// The newest month is only part-recorded (the export stops mid-month): leave it out, or it reads as a dip.
const newest = new Date(Math.max(...rows.map((r) => day(r).getTime())));
const months = count(
  rows
    .filter((r) => day(r).getUTCMonth() !== newest.getUTCMonth())
    .map((r) => `${day(r).getUTCMonth()}`),
);
const monthAvg = [...months.values()].reduce((a, b) => a + b, 0) / months.size;
const dows = count(rows.map((r) => day(r).getUTCDay()));

const shape = {
  note: 'Aggregates only, derived by tools/demo-shape-extract.mjs. Nothing here identifies a plant, person or machine.',
  rows: rows.length,
  codeShare: share(count(rows.map((r) => r.maintCode).filter(Boolean)), rows.length),
  electricalShare: round(rows.filter((r) => r.electMech === 'E').length / rows.length),
  downMinQuantiles: quantiles(withTime.map((r) => r.downMin)),
  responseMinQuantiles: quantiles(withResp.map((r) => r.respMin)),
  shiftOneShare: round(rows.filter((r) => String(r.shift).startsWith('1')).length / rows.length),
  weekdayWeight: Object.fromEntries(
    [0, 1, 2, 3, 4, 5, 6].map((d) => [d, round((dows.get(d) ?? 0) / (rows.length / 7))]),
  ),
  /** Breakdowns in each calendar month (0 = January) relative to the average month, where the history has it. */
  monthWeight: Object.fromEntries([...months].map(([m, n]) => [m, round(n / monthAvg, 2)])),
  topMachineShare: { '10%': round(top(0.1) / rows.length), '20%': round(top(0.2) / rows.length) },
  spareUsedShare: round(rows.filter((r) => r.spare1 && r.spare1 !== 'No').length / rows.length),
  observedBy: share(count(rows.map((r) => r.observedBy).filter(Boolean)), rows.length),
};
writeFileSync('apps/server/src/seed/demo-shape.json', `${JSON.stringify(shape, null, 2)}\n`);
new Console(process.stdout).log(JSON.stringify(shape).slice(0, 400));
