import {
  ASSET_KINDS,
  REGISTER_LEAD_DAYS,
  assetRegisterReplySchema,
  type AssetKind,
  type AssetRegisterReply,
  type MachineReply,
} from '@uptimo/shared/plant-settings';
import type { ServiceTypeReply } from '@uptimo/shared/services';
import type { Person } from '@uptimo/shared/config';
import type { CrudCtx, CrudSpec, LabelKey } from '../../../patterns/crud-spec.js';
import { peopleLookup } from './people-lookup.js';

/**
 * The plant's asset register (ticket 51a, R6): AMC, warranty, legal tests and calibrations in one generated list.
 * The watch day is `dueOn ?? endsOn` — never `startsOn` (R8) — and the owner is the one person the notice reaches
 * (R9). The type/test text lives in `notes` in R4's convention, so the hint states it.
 */

const machines = { key: 'machines', path: '/api/v1/machines' };
const serviceTypes = { key: 'service-types', path: '/api/v1/settings/service-types' };

const people = peopleLookup;

const KIND_KEY: Record<AssetKind, LabelKey> = {
  amc: 'plant.registers.kind.amc',
  warranty: 'plant.registers.kind.warranty',
  legal: 'plant.registers.kind.legal',
  calibration: 'plant.registers.kind.calibration',
};

const rowsOf = <T,>(c: CrudCtx, name: string) => (c.lookups[name] as T[] | undefined) ?? [];
const kindText = (kind: AssetKind, c: CrudCtx) => c.t(KIND_KEY[kind]);
/** A line's type name when it has one (ADR 0343), else its kind's word. */
const typeText = (row: AssetRegisterReply, c: CrudCtx): string =>
  (row.serviceTypeId
    ? rowsOf<ServiceTypeReply>(c, 'serviceTypes').find((type) => type.id === row.serviceTypeId)
        ?.name
    : undefined) ?? kindText(row.kind, c);
const machineCode = (c: CrudCtx, id: string | null): string | null =>
  id
    ? (rowsOf<MachineReply>(c, 'machines').find((machine) => machine.id === id)?.code ?? null)
    : null;
const machineText = (row: AssetRegisterReply, c: CrudCtx) =>
  machineCode(c, row.machineId) ?? c.t('plant.registers.noMachine');
const ownerName = (c: CrudCtx, id: string | null): string | null =>
  id ? (rowsOf<Person>(c, 'people').find((person) => person.id === id)?.name ?? null) : null;
export const watchOf = (row: AssetRegisterReply): string | null => row.dueOn ?? row.endsOn;

const machineChoices = (c: CrudCtx) =>
  rowsOf<MachineReply>(c, 'machines')
    .map((machine) => ({ value: machine.id, label: machine.code }))
    .sort((a, b) => a.label.localeCompare(b.label));
const ownerChoices = (c: CrudCtx) =>
  rowsOf<Person>(c, 'people')
    .filter((person) => person.active)
    .map((person) => ({ value: person.id, label: person.name }));

/** The form's line: when the reminder starts, and that nobody is told without an owner (R8/R9). */
const formWatch = (values: Record<string, string>, row: AssetRegisterReply | null): string | null =>
  [values.dueOn, values.endsOn, row?.dueOn, row?.endsOn].find(Boolean) ?? null;

const formLead = (values: Record<string, string>, row: AssetRegisterReply | null): number =>
  (values.leadDays ?? '').trim() === ''
    ? (row?.leadDays ?? REGISTER_LEAD_DAYS)
    : Number(values.leadDays);

function registerNote(values: Record<string, string>, row: AssetRegisterReply | null, c: CrudCtx) {
  const watch = formWatch(values, row);
  const reminder = watch
    ? c.t('plant.registers.remindBefore', { days: formLead(values, row), date: watch })
    : c.t('plant.registers.noWatchNote');
  const owner = values.ownerPersonId ?? row?.ownerPersonId;
  return [
    reminder,
    owner ? null : c.t('plant.registers.noOwnerNote'),
    c.t('plant.registers.notesHint'),
  ]
    .filter(Boolean)
    .join(' ');
}

export const registersSpec: CrudSpec<AssetRegisterReply> = {
  key: 'registers',
  path: '/api/v1/settings/registers',
  schema: assetRegisterReplySchema,
  titleKey: 'plant.registers.title',
  emptyKey: 'plant.registers.empty',
  addKey: 'plant.registers.add',
  introKey: 'plant.registers.intro',
  footnoteKey: 'plant.audit',
  lookups: { machines, people, serviceTypes },
  readOnly: {
    serviceTypeId: 'The type is picked on the machine page card (Add a line, Change), ADR 0343',
    months: 'Set with the type on the machine page card; the end or due date follows from it',
    contractId: 'Set when one line is saved for several machines on the machine page card',
    notRenewing: 'Ticked on the machine page card or from the Action Center nudge',
  },
  switchOff: { hintKey: 'plant.registers.removeHint', sendReason: true },
  fields: [
    {
      name: 'kind',
      labelKey: 'plant.registers.kind',
      required: true,
      kind: 'choice',
      choices: (c) => ASSET_KINDS.map((kind) => ({ value: kind, label: kindText(kind, c) })),
    },
    {
      name: 'machineId',
      labelKey: 'plant.registers.machine',
      kind: 'choice',
      choices: machineChoices,
    },
    { name: 'vendor', labelKey: 'plant.registers.vendor' },
    { name: 'reference', labelKey: 'plant.registers.reference' },
    { name: 'startsOn', labelKey: 'plant.registers.startsOn', kind: 'date' },
    { name: 'endsOn', labelKey: 'plant.registers.endsOn', kind: 'date' },
    { name: 'dueOn', labelKey: 'plant.registers.dueOn', kind: 'date' },
    { name: 'leadDays', labelKey: 'plant.registers.leadDays', kind: 'number' },
    {
      name: 'ownerPersonId',
      labelKey: 'plant.registers.owner',
      kind: 'choice',
      choices: ownerChoices,
    },
    { name: 'notes', labelKey: 'plant.registers.notes' },
  ],
  look: (row, c) => {
    const watch = watchOf(row);
    const owner = ownerName(c, row.ownerPersonId);
    return {
      title: `${typeText(row, c)} · ${machineText(row, c)}`,
      subRepeats: true,
      sub: [
        watch ?? c.t('plant.registers.watchNone'),
        owner ?? c.t('plant.registers.ownerNone'),
      ].join(' · '),
    };
  },
  columns: [
    {
      // The line's service type (or its kind when it has none): "Service", so it never reads as a second "Kind".
      labelKey: 'plant.registers.service',
      cell: (row, c) => typeText(row, c),
      sortKey: (row, c) => `${row.kind} ${typeText(row, c)}`,
    },
    {
      labelKey: 'plant.registers.machine',
      cell: (row, c) => machineText(row, c),
      sortKey: (row, c) => machineText(row, c),
    },
    {
      labelKey: 'plant.registers.dateColumn',
      cell: (row, c) => watchOf(row) ?? c.t('plant.registers.watchNone'),
      sortKey: (row) => watchOf(row) ?? '',
    },
    {
      labelKey: 'plant.registers.lead',
      cell: (row, c) => c.t('plant.registers.leadDaysValue', { days: row.leadDays }),
      sortKey: (row) => row.leadDays,
    },
    {
      labelKey: 'plant.registers.owner',
      cell: (row, c) => ownerName(c, row.ownerPersonId) ?? c.t('plant.registers.ownerNone'),
      sortKey: (row, c) => ownerName(c, row.ownerPersonId) ?? '',
    },
  ],
  filter: {
    allKey: 'plant.registers.allKinds',
    options: (c) => ASSET_KINDS.map((kind) => ({ code: kind, name: kindText(kind, c) })),
    of: (row) => row.kind,
  },
  search: {
    labelKey: 'plant.registers.search',
    text: (row, c) =>
      [machineText(row, c), row.vendor, row.reference, row.notes, ownerName(c, row.ownerPersonId)]
        .filter(Boolean)
        .join(' '),
  },
  note: registerNote,
};
