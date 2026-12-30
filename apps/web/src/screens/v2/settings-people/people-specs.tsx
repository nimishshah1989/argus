/* eslint-disable i18next/no-literal-string -- prop values only; every visible string goes through t() */
import {
  LOGIN_ROLES,
  loginAdminSchema,
  personAdminSchema,
  type LoginAdmin,
  type PersonAdmin,
} from '@uptimo/shared/people';
import { type ShiftReply } from '@uptimo/shared/plant-settings';
import { formatDateTime } from '../../../components/format.js';
import { defineResource } from '../../../data/index.js';
import type { CrudChoice, CrudCtx, CrudSpec } from '../../../patterns/crud-spec.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { bareCell } from '../cell-name.js';
import { AccessCell, LevelCell, openWord, personHref } from './access-cell.js';
import { WhatsAppLogin } from './whatsapp-button.js';

const people = defineResource<PersonAdmin, PersonAdmin>({ key: 'people', path: '/api/v1/people' });
const signOut = defineResource<{ ended: number }>({
  key: 'people',
  path: '/api/v1/people/:id/sign-out',
});

const TEAMS = ['maintenance', 'production', 'vendor'] as const;
const teamOf = (row: PersonAdmin, c: CrudCtx) => c.t(`people.team.${row.team}`);
const cellText = (cell: string | null, c: CrudCtx) =>
  cell ? c.t('people.cellN', { cell: bareCell(cell) }) : c.t('people.cell.none');
/** The team, and the cell when there is one: a missing cell is left out, never "No cell" down the list. */
const teamCell = (row: PersonAdmin, c: CrudCtx) =>
  row.cell
    ? `${teamOf(row, c)} · ${c.t('people.cellN', { cell: bareCell(row.cell) })}`
    : teamOf(row, c);
/** The team, and under it the cell in grey when there is one (a missing cell is left out, never "No cell"). */
function TeamCell({ row, c }: { row: PersonAdmin; c: CrudCtx }) {
  return (
    <>
      {teamOf(row, c)}
      {row.cell ? (
        <span className="v2-crud-sub">{c.t('people.cellN', { cell: bareCell(row.cell) })}</span>
      ) : null}
    </>
  );
}
/** A value the person does not have yet: a quiet dash, not a warning on every row. */
const Quiet = () => <span className="v2-sub">—</span>;
/** A last sign-in reads as a plant date and time, the same day the audit filters use. */
const signInText = (iso: string | null, c: CrudCtx) =>
  iso ? formatDateTime(iso, c.timeZone, true) : c.t('people.never');
const shiftChoices = (c: CrudCtx): CrudChoice[] =>
  (c.lookups.shifts as ShiftReply[]).map((shift) => ({ value: shift.code, label: shift.name }));
const roleChoices = (c: CrudCtx): CrudChoice[] =>
  LOGIN_ROLES.map((role) => ({ value: role, label: c.t(`people.role.${role}`) }));
const personChoices = (c: CrudCtx): CrudChoice[] =>
  (c.lookups.people as PersonAdmin[])
    .filter((person) => person.active)
    .map((person) => ({ value: person.id, label: person.name }));
const personOf = (c: CrudCtx, id: string | null) =>
  id ? (c.lookups.people as PersonAdmin[]).find((p) => p.id === id) : undefined;
const personName = (c: CrudCtx, id: string | null) => personOf(c, id)?.name ?? '';

export const peopleSpec: CrudSpec<PersonAdmin> = {
  key: 'people',
  path: '/api/v1/people',
  schema: personAdminSchema,
  titleKey: 'people.title',
  emptyKey: 'people.empty',
  addKey: 'people.add',
  introKey: 'people.intro',
  footnoteKey: 'people.audit',
  lookups: {
    logins: { key: 'logins', path: '/api/v1/logins' },
    shifts: { key: 'shifts', path: '/api/v1/shifts' },
  },
  switchOff: { hintKey: 'people.switchOff.hint', sendReason: true },
  bulk: {
    actions: [
      {
        id: 'shift',
        labelKey: 'people.bulk.shift',
        titleKey: 'people.bulk.shift.title',
        field: { name: 'defaultShift', labelKey: 'people.shift', choices: shiftChoices },
        run: async (row, values) => {
          await people.update(row.id, { defaultShift: values.defaultShift });
        },
      },
      {
        id: 'signOut',
        labelKey: 'people.bulk.signOut',
        titleKey: 'people.bulk.signOut.title',
        hintKey: 'people.bulk.signOut.hint',
        doneKey: 'people.bulk.signOut.done',
        run: async (row, values) => {
          const reply = await signOut.create<{ ended: number }>(
            { reason: values.reason },
            { id: row.id },
          );
          return reply.ended;
        },
      },
      {
        id: 'off',
        labelKey: 'people.bulk.off',
        titleKey: 'people.bulk.off.title',
        hintKey: 'people.bulk.off.hint',
        run: async (row, values) => {
          await people.update(row.id, { active: false, reason: values.reason });
        },
      },
    ],
  },
  hidden: {
    pending: 'The server flags a name that matches an erased person; shown, never edited.',
  },
  readOnly: {
    lastSignInAt: 'Shown in the list; the form never edits it.',
    employeeCode: 'Read to propose a user ID when a login is sent on WhatsApp; set by the HR file.',
  },
  fields: [
    { name: 'name', labelKey: 'people.name', required: true },
    { name: 'shortName', labelKey: 'people.shortName' },
    { name: 'phone', labelKey: 'people.phone' },
    {
      name: 'team',
      labelKey: 'people.team',
      kind: 'choice',
      required: true,
      choices: (c) => TEAMS.map((team) => ({ value: team, label: c.t(`people.team.${team}`) })),
    },
    { name: 'title', labelKey: 'people.jobTitle' },
    { name: 'cell', labelKey: 'people.cell' },
    {
      name: 'defaultShift',
      labelKey: 'people.shift',
      kind: 'choice',
      choices: shiftChoices,
    },
  ],
  // 29 Dec, second pass (Nimish: "a properly colour coded list with some sense of sorting"; then "don't move stuff
  // around", Bhaven already uses it): the same columns in the same places; the level is a coloured pill, Access says
  // Full or some in words on one line, and the list opens grouped by team, heads first, switched-off people last.
  look: (row, c) => ({
    title: row.name,
    sub: row.title ?? undefined,
    tag: row.pending ? (
      <KeyPill text={c.t('people.pending')} tone="risk" icon="alert" />
    ) : undefined,
  }),
  columns: [
    {
      labelKey: 'people.teamCell',
      cell: (row, c) => <TeamCell row={row} c={c} />,
      sortKey: (row, c) => teamCell(row, c),
      group: (row) => (row.active ? row.team : 'off'),
      initialSort: 'asc',
    },
    {
      labelKey: 'people.shift',
      cell: (row, c) =>
        row.defaultShift ? c.t('people.shiftCode', { code: row.defaultShift }) : <Quiet />,
      sortKey: (row) => row.defaultShift ?? '',
    },
    {
      labelKey: 'people.level',
      cell: (row) => <LevelCell personId={row.id} active={row.active} />,
    },
    { labelKey: 'people.access', cell: (row) => <AccessCell personId={row.id} /> },
    {
      labelKey: 'people.phoneShort',
      cell: (row) => (row.phone?.trim() ? row.phone : <Quiet />),
      sortKey: (row) => row.phone ?? '',
    },
  ],
  search: {
    labelKey: 'people.search',
    text: (row) => `${row.name} ${row.shortName ?? ''} ${row.phone ?? ''} ${row.title ?? ''}`,
  },
  selects: (c) => [
    {
      key: 'team',
      labelKey: 'people.team',
      allKey: 'people.teamAll',
      value: (row) => teamOf(row, c),
    },
  ],
  rowExtra: (row, c) =>
    row.active ? (
      <WhatsAppLogin person={row} logins={(c.lookups.logins ?? []) as LoginAdmin[]} />
    ) : null,
  open: {
    labelKey: (row, c) => openWord(c.lookups.logins as LoginAdmin[], row.id),
    href: (row) => personHref(row.id),
    only: true,
  },
};

const loginRoleText = (row: LoginAdmin, c: CrudCtx) => c.t(`people.role.${row.role}`);

export const loginsSpec: CrudSpec<LoginAdmin> = {
  key: 'logins',
  path: '/api/v1/logins',
  schema: loginAdminSchema,
  titleKey: 'people.logins.title',
  emptyKey: 'people.logins.empty',
  addKey: 'people.logins.add',
  introKey: 'people.logins.intro',
  footnoteKey: 'people.audit',
  lookups: {
    people: { key: 'people', path: '/api/v1/people' },
  },
  switchOff: { hintKey: 'people.login.off.hint' },
  switchOn: {
    field: 'temporaryPassword',
    labelKey: 'people.login.password',
    hintKey: 'people.login.switchOn.hint',
  },
  hidden: {
    mustChangePassword:
      'Set by a temporary password and cleared when the person changes it; this screen never edits it.',
    accessRoleId:
      'A plant-made role (ADR 0130) is given to a login on the Access screen, which ships with its own wireframe; until then this form sets the built-in role only.',
  },
  readOnly: { lastSignInAt: 'Shown in the list; the form never edits it.' },
  note: (_values, _row, c) => c.t('people.login.note'),
  fields: [
    { name: 'username', labelKey: 'people.username', required: true, addOnly: true },
    { name: 'role', labelKey: 'people.role', kind: 'choice', required: true, choices: roleChoices },
    {
      name: 'shared',
      labelKey: 'people.login.kind',
      kind: 'choice',
      required: true,
      choices: (c) => [
        { value: 'false', label: c.t('people.login.personal') },
        { value: 'true', label: c.t('people.login.shared') },
      ],
    },
    { name: 'personId', labelKey: 'people.person', kind: 'choice', choices: personChoices },
    { name: 'cell', labelKey: 'people.login.cell' },
    {
      name: 'temporaryPassword',
      labelKey: 'people.login.password',
      requiredOnAdd: true,
    },
  ],
  // The name alone: the grey line under it repeated the Role and Used by columns (29 Dec).
  look: (row) => ({ title: row.username }),
  columns: [
    {
      labelKey: 'people.role',
      cell: (row, c) => loginRoleText(row, c),
      sortKey: (row, c) => loginRoleText(row, c),
    },
    // One cell for who uses the login (29 Dec, to fit a laptop): the person, or "Shared" with the phone's cell.
    {
      labelKey: 'people.login.usedBy',
      cell: (row, c) => {
        if (row.shared)
          return (
            <span className="v2-row v2-gap-6">
              <KeyPill text={c.t('people.login.shared')} tone="neutral" />
              {row.cell ? (
                <EntityChip kind="cell" id={row.cell} label={cellText(row.cell, c)} />
              ) : null}
            </span>
          );
        const person = personOf(c, row.personId);
        return person ? <EntityChip kind="person" id={person.id} label={person.name} /> : '';
      },
      sortKey: (row, c) => (row.shared ? `0${row.cell ?? ''}` : `1${personName(c, row.personId)}`),
    },
    {
      labelKey: 'people.lastSignIn',
      cell: (row, c) => signInText(row.lastSignInAt, c),
      sortKey: (row) => row.lastSignInAt ?? '',
    },
  ],
  search: { labelKey: 'people.login.search', text: (row) => row.username },
  filter: {
    allKey: 'people.roleAll',
    options: (c) => LOGIN_ROLES.map((role) => ({ code: role, name: c.t(`people.role.${role}`) })),
    of: (row) => row.role,
  },
};
