import type { AuditRegisterId } from '@uptimo/shared';
import type { AuditPack, AuditRegister, Cell } from './common.js';
import type { Sheet } from '../xlsx.js';

/** Excel allows 31 characters and no `[]:*?/\` in a sheet name, so each register has a short name of its own. */
const SHEET_NAMES: Record<AuditRegisterId, string> = {
  machines: 'Machines',
  pm: 'PM plan vs done',
  breakdowns: 'Breakdowns',
  kpis: 'MTTR MTBF by machine',
  trend: 'MTTR MTBF by month',
  calibration: 'Tests and calibration',
  spares: 'Critical spares',
  changes: 'Changes',
};

const NOT_SET = 'NOT SET';

function sheetOf(r: AuditRegister): Sheet {
  const h = r.header;
  const rows: Cell[][] = [
    [r.title],
    [r.clauses],
    [
      'Form no.',
      h.formNo ?? NOT_SET,
      'Revision',
      h.revision ?? NOT_SET,
      'Revision date',
      h.revisionDate ?? NOT_SET,
    ],
    ['Prepared by', h.preparedBy ?? NOT_SET, 'Approved by', h.approvedBy ?? NOT_SET],
    [],
    r.columns,
    ...r.rows,
    [],
    ...r.summary.map((line): Cell[] => [line]),
    ...r.gaps.map((line): Cell[] => [`GAP: ${line}`]),
  ];
  return { name: SHEET_NAMES[r.id], rows };
}

/** The pack as a workbook: a cover with the gaps, then one sheet per register, headed like its page in the PDF. */
export function auditPackSheets(pack: AuditPack): Sheet[] {
  const cover: Cell[][] = [
    [`Audit pack: ${pack.tenant}`],
    [`Period ${pack.from} to ${pack.to}`],
    [`Made on ${pack.generatedOn} by ${pack.generatedBy}`],
    [],
    ['Register', 'Sheet', 'Rows', 'Gaps'],
    ...pack.registers.map((r): Cell[] => [
      r.title,
      SHEET_NAMES[r.id],
      r.rows.length,
      r.gaps.length + r.headerMissing.length,
    ]),
    [],
    ['Not in this pack'],
    ...pack.notIncluded.map((line): Cell[] => [line]),
  ];
  return [{ name: 'Cover', rows: cover }, ...pack.registers.map(sheetOf)];
}
