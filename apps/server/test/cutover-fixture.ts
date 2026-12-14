import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { workbookBytes, type Sheet } from '../../../packages/shared/src/xlsx.js';

/**
 * A made-up workbook in the shape of the platform's Excel export: the same 18 tab names, title rows and column
 * names, with invented rows. Machine codes that exist on the seeded plant (TC-3, VC-6, …) are real codes; TC-91 and
 * VC-91 are not on any register, and every person is invented.
 */
type Row = (string | number)[];
const TITLE: Row[] = [
  ['MADE-UP ENGINEERING PVT. LTD.'],
  ['LIST OF MACHINERY'],
  ['DOC. NO.- X-F-01'],
];

const register = (title: string, header: Row, rows: Row[]): Row[] => [
  ...TITLE,
  [title],
  header,
  ...rows,
];
const PLAIN =
  'Sr.|Machine ID|Category|Make|Model|Serial No|Year|Date of Purchase|Power(KVA)|Location|Cell|Length(mm)|Width(mm)|Age (Yrs)|Efficiency Factor (%)';
const CNC =
  'Sr.|Machine ID|Segment|Category|Make|Model|Serial No|Controller|Ctrl Model|Ctrl Sr No|Year|Date of Purchase|Power(KVA)|Location|Cell|Asset Code|Length(mm)|Width(mm)|Conveyor|Age (Yrs)|Efficiency Factor (%)';
const LOG =
  'Sr.|Machine ID|Date|Month|Shift|Problem Description|Observed By|Corrective Action|Done By|Supported By|Machine downtime (Min)|Machine downtime (Hrs)|Maint Code|E/M|PM(Hrs)|Spare 1|Cost 1|Spare 2|Cost 2|Spare 3|Cost 3|Total Spare Cost|Record ID|Response time (Min)|Repair time (Min)|Section|Ticket ID|Ticket No.|Source|Follow-up (Min)';

const cnc = (sr: number, code: string, category: string, cell: string): Row =>
  `${sr}|${code}|CNC|${category}|Makewell|MW-20|S-${sr}|Ctrl One|C-1|C${sr}|2015|2015-04-01|12|841-A|${cell}|130${sr}|4500|2500|R|11|`.split(
    '|',
  );
const plain = (sr: number, code: string, category: string): Row =>
  `${sr}|${code}|${category}|Makewell|MW-5|P-${sr}|2018|2018-08-01|5|486|6|4200|2400|8|`.split('|');

/** A typed log row: no ticket, no response or repair minutes. */
const typed = (sr: number, machine: string, date: string, down: number): Row =>
  `${sr}|${machine}|${date}|Jan|1|Coolant pump tripped|Operator|Reset the overload|Tarak P||${down}|${down / 60}|E|E|0||0||0||0|0|bd_fix000${sr}|||CNC|||Excel|`.split(
    '|',
  );
/** A phone row: his ticket number and id, with response, repair and (sometimes) follow-up minutes. */
const phone = (sr: number, machine: string, no: string, follow: string): Row =>
  `${sr}|${machine}|05-11-2026|Nov|2|Spindle alarm on screen|Operator|Drive reset, trial ok|Navya S|Ojas M|40|0.67|SP|M|0|Belt|0||0||0|0|bd_live_fix0${sr - 6}|6|34|CNC|t_${no.toLowerCase()}|${no}|Phone|${follow}`.split(
    '|',
  );

export const FIXTURE_SHEETS: Sheet[] = [
  {
    name: 'CNC Machine Master',
    rows: register('LIST OF CNC MACHINES', CNC.split('|'), [
      cnc(1, 'TC-3', 'Turning Center', '7'),
      cnc(2, 'VC-6', 'Vertical Machining Center', '2'),
      cnc(3, 'TMC-2', 'Turn Mill Center', '2'),
      cnc(4, 'TC-91', 'Turning Center', '3'),
      cnc(5, 'VC-91', 'Vertical Machining Center', '3'),
    ]),
  },
  {
    name: 'Conventional Machines',
    rows: register('LIST OF CONVENTIONAL MACHINES', PLAIN.split('|'), [
      plain(1, 'BS-01', 'Bandsaw'),
    ]),
  },
  {
    name: 'Process Machines',
    rows: register('LIST OF PROCESSING MACHINES', PLAIN.split('|'), [
      plain(1, 'HTP-1', 'Hydrostatic Test Pump'),
    ]),
  },
  {
    name: 'DG Sets',
    rows: register(
      'LIST OF DG SETS',
      'Sr.|DG ID|Make|Model|Serial No|Year|Date of Purchase|Capacity(KVA)|Location|Cell|Length(mm)|Width(mm)|Age (Yrs)'.split(
        '|',
      ),
      ['1|DG-1|Genmake|G320|G-1|2022|2022-06-01|320|434||5000|1550|4'.split('|')],
    ),
  },
  {
    name: 'Utilities',
    rows: register('LIST OF UTILITY EQUIPMENT', PLAIN.split('|'), [
      plain(1, 'COMP.-01', 'Air Compressor'),
    ]),
  },
  {
    name: 'Breakdown Log',
    rows: [
      ...TITLE,
      LOG.split('|'),
      typed(1, 'TC-3', '12-01-2026', 60),
      typed(2, 'VC-6', '13-01-2026', 120),
      typed(3, 'TMC-2', '02-02-2026', 30),
      typed(4, 'TC-91', '03-03-2026', 45),
      typed(5, 'BS-01', '04-03-2026', 15),
      typed(6, 'ZZ-1', '05-03-2026', 15),
      phone(7, 'TC-3', 'BD-0701', ''),
      phone(8, 'TC-3', 'BD-0701', ''),
      phone(9, 'VC-6', 'BD-0702', '30'),
      phone(10, 'VC-91', 'BD-0703', '0'),
      phone(11, 'TMC-2', 'BD-0704', ''),
      typed(12, 'TC-3', '31-02-2026', 20),
    ],
  },
  {
    name: 'Cell Change Log',
    rows: [
      'Date|Machine ID|From Cell|To Cell|From Location|To Location|Record ID'.split('|'),
      '03-08-2026|VC-6|4|2|434|841-B|cellchg_fix1'.split('|'),
      '17-08-2026|TMC-2|1|2|445|841-B|cellchg_fix2'.split('|'),
      'someday|TC-3|1|2|445|445|cellchg_fix3'.split('|'),
      '17-08-2026|TMC-2|1|2|445|841-B|cellchg_fix4'.split('|'),
    ],
  },
  { name: 'Why-Why Analysis', rows: ['Machine ID|Date|Down (Hrs)|Problem|Why 1'.split('|')] },
  {
    name: 'Settings',
    rows: [
      ['Parameter', 'Value'],
      ['Production Hrs/Day', '20'],
    ],
  },
  {
    name: 'PM Plan',
    rows: [
      ...TITLE,
      'Sr.|Machine ID|Plan date|Source|Record ID|Done date|Target date|Machine shift|Routine'.split(
        '|',
      ),
      '1|TC-3|2026-01-02|plan|pm_fix1||||'.split('|'),
      '2|VC-6|2026-07-02|plan|pm_fix2||||'.split('|'),
      '3|TMC-2|2026-03-09|plan|pm_fix3|2026-03-11|||'.split('|'),
    ],
  },
  {
    name: 'AMC & Warranty',
    rows: register(
      'AMC / EXTENDED WARRANTY',
      'Sr.|Machine ID|Type|Start date|Tenure (months)|End date|Vendor / contract no.|Not renewing'.split(
        '|',
      ),
      ['1|TC-3|AMC|2026-04-01|12|||'.split('|')],
    ),
  },
  {
    name: 'Legal Compliance',
    rows: register(
      'LEGAL COMPLIANCE',
      'Sr.|Machine ID|Test / calibration|Form No|Last test date|Valid for (months)|Next due|Certificate / report no.'.split(
        '|',
      ),
      ['1|COMP.-01|Pressure vessel test|Form 11||24||'.split('|')],
    ),
  },
  {
    name: 'PM Reports',
    rows: [
      'Sr.|Machine ID|Actual date|Plan date|Done by|Points|Points not ticked|Measurements|Comments|Remarks|Reviewed by|Prod. supervisor|Maint. supervisor|Record ID|Data'.split(
        '|',
      ),
      '1|TMC-2|2026-03-11|2026-03-09|Tarak P|26||||||Zubin K|Navya S|pmr_fix1|{}'.split('|'),
    ],
  },
  { name: 'App Settings', rows: [['Key', 'Part', 'Value (do not edit)']] },
  { name: 'Analytics 1 - BD%', rows: [['ANALYTICS 1']] },
  { name: 'Analytics 2 - Category-Cell', rows: [['ANALYTICS 2']] },
  { name: 'Analytics 3 - MTTR-MTBF', rows: [['ANALYTICS 3']] },
  { name: 'Analytics 4 - Manpower', rows: [['ANALYTICS 4']] },
];

/** The fixture as a real .xlsx file in a temporary folder, so a test reads it the way the command does. */
export function writeFixtureWorkbook(): string {
  const file = join(mkdtempSync(join(tmpdir(), 'cutover-fixture-')), 'export.xlsx');
  writeFileSync(file, workbookBytes(FIXTURE_SHEETS));
  return file;
}
