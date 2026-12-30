import type { SetupTemplateStep } from './setup.js';

/**
 * Two invented rows per template (S83): shown under the columns on the list's upload panel, so a person sees what a
 * filled file looks like before downloading it. Keys are the columns' own; an absent key is an empty cell.
 */
export const SETUP_SAMPLES: Record<SetupTemplateStep, readonly Record<string, string>[]> = {
  segments: [
    { code: 'CNC', name: 'CNC machining', sort: '0', showOnBoard: 'Yes' },
    { code: 'UTIL', name: 'Utilities', sort: '1', showOnBoard: 'No' },
  ],
  groups: [
    { segmentCode: 'CNC', code: 'VMC', name: 'Vertical machining', sort: '0' },
    { segmentCode: 'UTIL', code: 'AIR', name: 'Compressed air', sort: '0' },
  ],
  machines: [
    {
      code: 'VC-11',
      category: 'VMC',
      segmentCode: 'CNC',
      groupCode: 'VMC',
      cell: '2',
      criticality: 'A',
    },
    {
      code: 'CP-01',
      category: 'Compressor',
      segmentCode: 'UTIL',
      groupCode: 'AIR',
      criticality: 'B',
    },
  ],
  shifts: [
    { code: '1', name: 'First shift', startsAt: '07:00', endsAt: '15:30' },
    { code: '3', name: 'Night shift', startsAt: '23:30', endsAt: '07:00' },
  ],
  people: [
    {
      name: 'Test Fitter',
      shortName: 'Fitter',
      team: 'maintenance',
      title: 'Fitter',
      defaultShift: '1',
    },
    { name: 'Test Operator', team: 'production', title: 'Operator', cell: '2' },
  ],
  'pm-plans': [
    { title: 'Quarterly PM', category: 'VMC', intervalDays: '90', hours: '4' },
    { machineCode: 'VC-11', pmType: 'Weekly lubrication', hours: '0.5', lastDoneOn: '2026-12-01' },
  ],
  glossary: [
    { source: 'chuck jam', english: 'Chuck jammed', direction: 'en' },
    { source: 'tel leak', english: 'Oil leak', direction: 'gu-Latn' },
  ],
  'pm-checklists': [
    { category: 'VMC', section: 'Mechanical', point: 'Spindle oil level', mandatory: 'Yes' },
    {
      category: 'VMC',
      pmType: 'Weekly lubrication',
      section: 'Mechanical',
      point: 'Spindle run-out',
      mandatory: 'Yes',
      unit: 'mm',
      min: '0',
      max: '0.01',
    },
  ],
  services: [
    {
      machineCode: 'VC-11',
      group: 'AMC and warranty',
      typeName: 'AMC (Comprehensive)',
      startsOn: '2026-04-01',
      months: '12',
      vendor: 'Machine maker',
    },
    {
      machineCode: 'VC-11',
      group: 'Calibration',
      typeName: 'Spindle runout check',
      startsOn: '2026-06-15',
      months: '6',
      reference: 'CAL-2026-07',
    },
  ],
  lists: [
    { list: 'Wait reasons', code: 'SPARES', label: 'Waiting for spares', pausesSla: 'Yes' },
    { list: 'Breakdown categories', code: 'ELEC', label: 'Electrical', needsLockout: 'Yes' },
  ],
  'pm-types': [
    {
      name: 'Weekly lubrication',
      categories: 'VMC',
      intervalDays: '7',
      standardMinutes: '30',
      doneBy: 'Maintenance',
    },
    {
      name: 'Daily oil check',
      categories: 'VMC, Compressor',
      intervalDays: '1',
      doneBy: 'Operator',
    },
  ],
  'service-types': [
    { kind: 'Calibration', name: 'Spindle runout check', months: '6' },
    { kind: 'Legal test', name: 'Pressure vessel test', form: 'Form 9', months: '12' },
  ],
  'duty-roster': [
    { date: '2027-01-04', shiftCode: '1', person: 'Test Fitter', level: 'L1' },
    { date: '2027-01-04', shiftCode: '3', person: 'Test Operator', level: 'L2' },
  ],
  logins: [
    { person: 'Test Fitter', username: 'test.fitter', role: 'Technician' },
    { person: 'Test Operator', username: 'test.operator', role: 'Operator' },
  ],
  'escalation-ladder': [
    {
      trigger: 'No acknowledgement',
      severityMin: 'S2',
      level: 'L2',
      notifyRole: 'Supervisor',
      delayMinutes: '15',
    },
    {
      trigger: 'Critical machine still down',
      severityMin: 'S1',
      level: 'L3',
      person: 'Test Fitter',
      delayMinutes: '60',
      repeatMinutes: '30',
      repeatCap: '3',
    },
  ],
  sla: [
    { severity: 'S1', ackMinutes: '15', restoreMinutes: '240', businessHoursOnly: 'No' },
    { severity: 'S2', ackMinutes: '30', restoreMinutes: '480', businessHoursOnly: 'No' },
  ],
  figures: [
    { setting: 'Production hours per day', value: '22' },
    { setting: 'Working days per year', value: '300' },
  ],
};
