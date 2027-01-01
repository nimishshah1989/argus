/** Entry point: program text in, moves, times, stops and findings out. */
import { checkMoves } from './checks.js';
import { resolveComp } from './comp.js';
import { dist } from './geometry.js';
import { interpret } from './interpret.js';
import type { Motion } from './path.js';
import type { Move, RunInput, RunResult, ToolTime } from './types.js';

function timed(m: Motion, rapidRate: number): Move {
  const len = dist(m.from, m.to);
  let seconds = m.seconds ?? 0;
  let feed = m.feed;
  if (m.kind === 'rapid') {
    feed = rapidRate;
    seconds = (len / rapidRate) * 60;
  } else if (m.kind === 'feed') {
    seconds = m.feed > 0 ? (len / m.feed) * 60 : 0;
  }
  return {
    kind: m.kind,
    from: m.from,
    to: m.to,
    seconds,
    line: m.line,
    tool: m.tool,
    spindle: m.spindle,
    feed,
    operation: m.operation,
  };
}

export function runProgram(input: RunInput): RunResult {
  const run = interpret(input);
  const findings = [...run.findings];
  const resolved = resolveComp(run.motions, findings);
  const rate = input.machine.rapidRate;
  const rateOk = Number.isFinite(rate) && rate > 0;
  if (!rateOk)
    findings.push({
      level: 'error',
      code: 'machine-rapid',
      line: 0,
      message: 'Machine rapid rate must be a positive number; rapids are timed as zero.',
    });
  const moves = resolved.map((m) => timed(m, rateOk ? rate : Infinity));
  findings.push(...checkMoves(moves, input, run.speeds));

  const byTool = new Map<number, ToolTime>();
  for (const m of moves) {
    // Moves before the first tool (homing) count in the total but get no row.
    if (!m.tool) continue;
    // A tool change counts against the tool coming in.
    const key = m.tool;
    const row = byTool.get(key) ?? { tool: key, cutting: 0, moving: 0, changing: 0, total: 0 };
    if (m.kind === 'toolChange') row.changing += m.seconds;
    else if (m.kind === 'feed' || m.kind === 'dwell') row.cutting += m.seconds;
    else row.moving += m.seconds;
    row.total += m.seconds;
    byTool.set(key, row);
  }
  const times = [...byTool.values()].sort((a, b) => a.tool - b.tool);
  const order = { error: 0, warning: 1, notice: 2 } as const;
  findings.sort((a, b) => order[a.level] - order[b.level] || a.line - b.line);
  return {
    moves,
    findings,
    stops: run.stops,
    times,
    totalSeconds: moves.reduce((s, m) => s + m.seconds, 0),
  };
}
