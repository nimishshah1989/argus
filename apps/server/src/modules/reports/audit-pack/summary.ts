import type { AuditPackFigures, AuditPackSummary, AuditRegisterSummary } from '@uptimo/shared';
import { addDays } from '@uptimo/shared';
import type { AuditPack, AuditRegister, Cell } from './common.js';

/** Half the score is the five header fields set, half is a register with no gaps. */
export function readyOf(reg: AuditRegister): number {
  const set = 5 - reg.headerMissing.length;
  return Math.round((set / 5) * 50 + (reg.gaps.length === 0 ? 50 : 0));
}

const num = (cell: Cell | undefined): number | null => (typeof cell === 'number' ? cell : null);

/** The five lead figures: PM compliance, and the whole-plant row of the per-machine register. */
export function figuresOf(pack: AuditPack): AuditPackFigures {
  const plant = pack.registers.find((r) => r.id === 'kpis')?.rows.at(-1);
  return {
    pmCompliance: pack.registers.find((r) => r.id === 'pm')?.figure ?? null,
    breakdowns: num(plant?.[1]) ?? 0,
    mttr: num(plant?.[4]),
    mtbf: num(plant?.[5]),
    availability: num(plant?.[6]),
  };
}

/** The same number of days straight before `from`, so a figure is compared like for like. */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const prevTo = addDays(from, -1);
  return { from: addDays(prevTo, -(days - 1)), to: prevTo };
}

export function summarize(
  pack: AuditPack,
  previous: AuditPack,
  forms: AuditPackSummary['forms'],
): AuditPackSummary {
  const registers: AuditRegisterSummary[] = pack.registers.map((r) => ({
    id: r.id,
    title: r.title,
    clauses: r.clauses,
    rows: r.rows.length,
    headerMissing: r.headerMissing,
    gaps: r.gaps,
    ready: readyOf(r),
  }));
  const ready = Math.round(registers.reduce((sum, r) => sum + r.ready, 0) / registers.length);
  return {
    from: pack.from,
    to: pack.to,
    previous: { from: previous.from, to: previous.to },
    ready,
    registers,
    forms,
    figures: figuresOf(pack),
    previousFigures: figuresOf(previous),
  };
}
