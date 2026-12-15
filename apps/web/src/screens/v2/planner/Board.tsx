/* eslint-disable i18next/no-literal-string -- class names, keys and option values only; every visible word goes through t() */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { POSITION_CATEGORIES, ROSTER_TEAMS, type PlannerChange } from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import {
  NO_FILTER,
  QUICK,
  boardModel,
  candidates,
  type BoardFilter,
  type BoardModel,
  type Placed,
  type PositionRow,
  type Reply,
} from './model.js';
import { Timeline } from './Timeline.js';

type Send = (changes: PlannerChange[]) => void;
const LONG = [8, 10, 12] as const;

/** His three shift tiles, the people placed and the machine hours of the day, for what the filters show. */
function Tiles({ model }: { model: BoardModel }) {
  const { t } = useTranslation();
  return (
    <div className="v2-grid v2-grid-4 v2-planner-tiles">
      {model.tiles.map((tile) => (
        <section key={tile.code} className="v2-card v2-pad v2-kpi">
          <p className="v2-kpi-label">
            {tile.name} · {tile.time}
          </p>
          <p className="v2-kpi-value">{t('planner.tile.placed', { ...tile })}</p>
          <p className="v2-sub">{t('planner.tile.sub', { ...tile })}</p>
        </section>
      ))}
      <section className="v2-card v2-pad v2-kpi">
        <p className="v2-kpi-label">{t('planner.tile.hours')}</p>
        <p className="v2-kpi-value">{t('planner.tile.covered', model.hours)}</p>
        <p className="v2-sub">{t('planner.tile.hours.sub', model.hours)}</p>
        <p className="v2-sub">{t('planner.tile.people', model.people)}</p>
      </section>
    </div>
  );
}

function Filters({
  model,
  filter,
  onChange,
}: {
  model: BoardModel;
  filter: BoardFilter;
  onChange: (next: BoardFilter) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="v2-planner-filters">
      <SelectField
        label={t('planner.filter.cell')}
        all={t('planner.filter.cell.all')}
        value={filter.cell}
        options={model.cells.map((cell) => ({ key: cell, label: cell }))}
        onChange={(cell) => onChange({ ...filter, cell })}
      />
      <SelectField
        label={t('planner.filter.role')}
        all={t('planner.filter.role.all')}
        value={filter.category}
        options={POSITION_CATEGORIES.map((c) => ({ key: c, label: t(`planner.category.${c}`) }))}
        onChange={(category) => onChange({ ...filter, category })}
      />
      <SelectField
        label={t('planner.filter.team')}
        all={t('planner.filter.team.all')}
        value={filter.team}
        options={ROSTER_TEAMS.map((team) => ({ key: team, label: t(`planner.team.${team}`) }))}
        onChange={(team) => onChange({ ...filter, team })}
      />
      <Segmented
        label={t('planner.quick')}
        options={QUICK.map((q) => ({ key: q, label: t(`planner.quick.${q}`) }))}
        value={filter.quick}
        onChange={(quick) => onChange({ ...filter, quick })}
      />
    </div>
  );
}

interface Slot {
  reply: Reply;
  row: PositionRow;
  shift: PositionRow['shifts'][number];
  send: Send | null;
}

/** One person on a position: the name, the hours of the shift (8, 10 or 12 as in his planner), and "take off". */
function Person({ slot, person }: { slot: Slot; person: Placed }) {
  const { t } = useTranslation();
  const where = {
    positionId: slot.row.position.id,
    shiftCode: slot.shift.code,
    personId: person.personId,
  };
  return (
    <li className={person.double ? 'v2-planner-person v2-planner-double' : 'v2-planner-person'}>
      <span>{person.name}</span>
      {slot.send ? (
        <>
          <select
            aria-label={t('planner.hours.of', { name: person.name })}
            value={person.hours ?? 8}
            onChange={(e) => {
              const hours = Number(e.target.value);
              slot.send!([{ op: 'hours', ...where, hours: hours === 8 ? null : hours }]);
            }}
          >
            {LONG.map((h) => (
              <option key={h} value={h}>
                {t('planner.hours', { h })}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="v2-row-action"
            aria-label={t('planner.remove.of', { name: person.name })}
            onClick={() => slot.send!([{ op: 'remove', ...where }])}
          >
            {t('planner.remove')}
          </button>
        </>
      ) : person.hours ? (
        <span className="v2-sub">{t('planner.hours', { h: person.hours })}</span>
      ) : null}
    </li>
  );
}

/** A position in one shift: who stands there, how many are missing, and the picker to place somebody. */
function ShiftCell({ slot }: { slot: Slot }) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const { row, shift, reply, send } = slot;
  const list = useMemo(
    () => (picking ? candidates(reply, row.position.id, shift.code) : []),
    [picking, reply, row.position.id, shift.code],
  );
  return (
    <td>
      <ul className="v2-planner-people">
        {shift.people.map((person) => (
          <Person key={person.personId} slot={slot} person={person} />
        ))}
      </ul>
      {shift.vacant > 0 ? (
        <KeyPill text={t('planner.vacant', { n: shift.vacant })} tone="risk" />
      ) : null}
      {send && row.position.active && !picking ? (
        <button type="button" className="v2-row-action" onClick={() => setPicking(true)}>
          {t('planner.place')}
        </button>
      ) : null}
      {send && picking ? (
        <select
          autoFocus
          aria-label={t('planner.place.on', { position: row.position.label, shift: shift.code })}
          value=""
          onBlur={() => setPicking(false)}
          onChange={(e) => {
            setPicking(false);
            if (e.target.value)
              send([
                {
                  op: 'place',
                  positionId: row.position.id,
                  shiftCode: shift.code,
                  personId: e.target.value,
                },
              ]);
          }}
        >
          <option value="">{t('planner.place.choose', { n: list.length })}</option>
          {list.map((p) => (
            <option key={p.id} value={p.id}>
              {[p.name, p.cell, p.machineGroup].filter(Boolean).join(' · ')}
            </option>
          ))}
        </select>
      ) : null}
    </td>
  );
}

function CellTable({
  reply,
  group,
  send,
}: {
  reply: Reply;
  group: BoardModel['groups'][number];
  send: Send | null;
}) {
  const { t } = useTranslation();
  return (
    <table className="v2-table v2-planner-table">
      <thead>
        <tr>
          <th scope="col">{t('planner.col.position')}</th>
          {reply.shifts.map((s) => (
            <th key={s.code} scope="col">
              {s.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {group.rows.map((row) => (
          <tr key={row.position.id} className={row.position.active ? undefined : 'v2-planner-off'}>
            <th scope="row">
              {row.position.machineId && row.machineCode ? (
                <EntityChip kind="machine" id={row.position.machineId} label={row.machineCode} />
              ) : null}
              {row.machineCode === row.position.label ? null : row.position.label}
              <span className="v2-sub">
                {[
                  row.position.section,
                  t(`planner.category.${row.position.category}`),
                  row.position.team === 'maintenance' ? t('planner.team.maintenance') : null,
                  row.position.active ? null : t('planner.position.off'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </th>
            {row.shifts.map((shift) => (
              <ShiftCell key={shift.code} slot={{ reply, row, shift, send }} />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The Board tab, after his: filters, the shift tiles, then every position by cell with the people of each shift. A
 * login that may not edit sees the same board without the controls.
 */
export function BoardTab({ reply, send }: { reply: Reply; send: Send | null }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<BoardFilter>(NO_FILTER);
  const [view, setView] = useState<'timeline' | 'table'>('timeline');
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const model = useMemo(() => boardModel(reply, filter), [reply, filter]);
  const toggle = (cell: string) =>
    setClosed((now) => {
      const next = new Set(now);
      if (!next.delete(cell)) next.add(cell);
      return next;
    });
  return (
    <>
      <Filters model={model} filter={filter} onChange={setFilter} />
      <Tiles model={model} />
      <div className="v2-crud-actions">
        <Button onClick={() => setClosed(new Set(model.cells))}>{t('planner.collapse')}</Button>
        <Button onClick={() => setClosed(new Set())}>{t('planner.expand')}</Button>
        <Button onClick={() => window.print()}>{t('planner.print')}</Button>
        <Segmented
          label={t('planner.view')}
          options={[
            { key: 'timeline', label: t('planner.view.timeline') },
            { key: 'table', label: t('planner.view.table') },
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      {model.groups.length === 0 ? <p className="v2-no-results">{t('planner.none')}</p> : null}
      {model.groups.map((group) => (
        <Panel
          key={group.cell}
          title={group.cell}
          sub={t('planner.cell.sub', { n: group.rows.length })}
          flush
          aside={
            <Button onClick={() => toggle(group.cell)}>
              {closed.has(group.cell) ? t('planner.open') : t('planner.close')}
            </Button>
          }
        >
          {closed.has(group.cell) ? null : view === 'timeline' ? (
            <Timeline reply={reply} model={model} group={group} send={send} />
          ) : (
            <CellTable reply={reply} group={group} send={send} />
          )}
        </Panel>
      ))}
    </>
  );
}
