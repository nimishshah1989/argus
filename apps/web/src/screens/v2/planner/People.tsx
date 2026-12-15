/* eslint-disable i18next/no-literal-string -- class names, keys and option values only; every visible word goes through t() */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import {
  EMPLOYMENT_TYPES,
  TWO_MACHINES,
  type PlannerPerson,
  type PlannerPersonUpdate,
} from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import { BOARD_KEY, updatePerson } from './api.js';
import type { Reply } from './model.js';

const PAGE = 50;
const text = (v: string): string | null => (v.trim() === '' ? null : v.trim());

type Draft = Required<PlannerPersonUpdate>;
const draftOf = (p: PlannerPerson): Draft => ({
  employeeCode: p.employeeCode,
  employmentType: p.employmentType,
  cell: p.cell,
  machineGroup: p.machineGroup,
  maxShiftHours: p.maxShiftHours,
  twoMachines: p.twoMachines,
  worksSunday: p.worksSunday,
  fixedShift: p.fixedShift,
  rosterRole: p.rosterRole,
});

function Choice<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V | null;
  options: { key: V; label: string }[];
  onChange: (value: V | null) => void;
}) {
  const { t } = useTranslation();
  return (
    <SelectField
      label={label}
      all={t('planner.person.unknown')}
      value={value ?? ''}
      options={options}
      onChange={(key) => onChange((key || null) as V | null)}
    />
  );
}

function Words({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <label className="v2-crud-field">
      {label}
      <input value={value ?? ''} onChange={(e) => onChange(text(e.target.value))} />
    </label>
  );
}

type SetField = <K extends keyof Draft>(key: K, value: Draft[K]) => void;

/** The answers his survey collected, one field each. */
function PersonFields({ reply, draft, set }: { reply: Reply; draft: Draft; set: SetField }) {
  const { t } = useTranslation();
  const yesNo = [
    { key: 'yes', label: t('planner.yes') },
    { key: 'no', label: t('planner.no') },
  ] as const;
  return (
    <>
      <Words
        label={t('planner.person.code')}
        value={draft.employeeCode}
        onChange={(v) => set('employeeCode', v)}
      />
      <Choice
        label={t('planner.person.type')}
        value={draft.employmentType}
        options={EMPLOYMENT_TYPES.map((k) => ({ key: k, label: t(`planner.type.${k}`) }))}
        onChange={(v) => set('employmentType', v)}
      />
      <Words label={t('planner.person.cell')} value={draft.cell} onChange={(v) => set('cell', v)} />
      <Words
        label={t('planner.person.group')}
        value={draft.machineGroup}
        onChange={(v) => set('machineGroup', v)}
      />
      <Words
        label={t('planner.person.role')}
        value={draft.rosterRole}
        onChange={(v) => set('rosterRole', v)}
      />
      <Choice
        label={t('planner.person.maxHours')}
        value={draft.maxShiftHours === null ? null : (String(draft.maxShiftHours) as '8')}
        options={(['8', '10', '12'] as const).map((h) => ({
          key: h as '8',
          label: t('planner.hours', { h }),
        }))}
        onChange={(v) => set('maxShiftHours', v === null ? null : Number(v))}
      />
      <Choice
        label={t('planner.person.two')}
        value={draft.twoMachines}
        options={TWO_MACHINES.map((k) => ({ key: k, label: t(`planner.two.${k}`) }))}
        onChange={(v) => set('twoMachines', v)}
      />
      <Choice
        label={t('planner.person.sunday')}
        value={draft.worksSunday === null ? null : draft.worksSunday ? 'yes' : 'no'}
        options={[...yesNo]}
        onChange={(v) => set('worksSunday', v === null ? null : v === 'yes')}
      />
      <Choice
        label={t('planner.person.fixed')}
        value={draft.fixedShift}
        options={reply.shifts.map((s) => ({ key: s.code, label: s.name }))}
        onChange={(v) => set('fixedShift', v)}
      />
    </>
  );
}

/** What a person agreed to and where they belong, kept on the person. */
function PersonForm({
  reply,
  person,
  onDone,
}: {
  reply: Reply;
  person: PlannerPerson;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft>(draftOf(person));
  const [problem, setProblem] = useState<string | null>(null);
  const set: SetField = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  async function save(): Promise<void> {
    try {
      await updatePerson(person.id, draft);
      await client.invalidateQueries({ queryKey: BOARD_KEY });
      onDone();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }
  return (
    <div className="v2-crud-form">
      <PersonFields reply={reply} draft={draft} set={set} />
      {problem ? <Notice tone="loss" title={problem} /> : null}
      <div className="v2-crud-actions">
        <Button primary onClick={() => void save()}>
          {t('planner.save')}
        </Button>
        <Button onClick={onDone}>{t('planner.cancel')}</Button>
      </div>
    </div>
  );
}

const matches = (p: PlannerPerson, q: string) =>
  [p.name, p.employeeCode, p.cell, p.machineGroup, p.rosterRole].some((v) =>
    v?.toLowerCase().includes(q),
  );

function PersonRow({ p, onEdit }: { p: PlannerPerson; onEdit: (() => void) | null }) {
  const { t } = useTranslation();
  // The HR number of a person: plain text, not a machine or a ticket that opens something.
  const hrNumber = p.employeeCode;
  return (
    <tr className={p.active ? undefined : 'v2-planner-off'}>
      <th scope="row">
        {p.name}
        {p.active ? null : <span className="v2-sub">{t('planner.person.left')}</span>}
      </th>
      <td>{hrNumber}</td>
      <td>{t(`planner.team.${p.team}`)}</td>
      <td>{p.cell}</td>
      <td>{p.machineGroup}</td>
      <td>{p.rosterRole}</td>
      <td>
        {[
          p.maxShiftHours ? t('planner.hours', { h: p.maxShiftHours }) : null,
          p.twoMachines && p.twoMachines !== 'no' ? t(`planner.two.${p.twoMachines}`) : null,
          p.fixedShift ? t('planner.person.fixedIn', { shift: p.fixedShift }) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </td>
      <td>
        {onEdit ? (
          <button type="button" className="v2-row-action" onClick={onEdit}>
            {t('planner.edit')}
          </button>
        ) : null}
      </td>
    </tr>
  );
}

/** The People tab: everyone the planner plans, production and maintenance, with what each agreed to. */
export function PeopleTab({ reply, canEdit }: { reply: Reply; canEdit: boolean }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [more, setMore] = useState(1);
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? reply.people.filter((p) => matches(p, q)) : reply.people;
  }, [reply.people, query]);
  const person = reply.people.find((p) => p.id === editing);
  return (
    <Panel
      title={t('planner.people.title', { n: found.length })}
      sub={t('planner.people.sub')}
      flush
      aside={
        <label className="v2-crud-field">
          {t('planner.people.search')}
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      }
    >
      {person ? (
        <PersonForm key={person.id} reply={reply} person={person} onDone={() => setEditing(null)} />
      ) : null}
      <table className="v2-table">
        <thead>
          <tr>
            {(['person', 'code', 'team', 'cell', 'group', 'role', 'agreed'] as const).map((h) => (
              <th key={h} scope="col">
                {t(`planner.col.${h}`)}
              </th>
            ))}
            <th scope="col" />
          </tr>
        </thead>
        <tbody>
          {found.slice(0, more * PAGE).map((p) => (
            <PersonRow key={p.id} p={p} onEdit={canEdit ? () => setEditing(p.id) : null} />
          ))}
        </tbody>
      </table>
      {found.length > more * PAGE ? (
        <div className="v2-crud-actions">
          <Button onClick={() => setMore(more + 1)}>{t('planner.more')}</Button>
        </div>
      ) : null}
    </Panel>
  );
}
