import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { POSITION_CATEGORIES, ROSTER_TEAMS, type PlannerPosition } from '@uptimo/shared';
import { Button } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { SelectField } from '../../../ui/v2/select-field.js';
import { createPosition, updatePosition } from './api.js';
import type { Reply } from './model.js';
import { Outcome, useSave } from './save.js';

type NewPosition = Pick<
  PlannerPosition,
  'cell' | 'label' | 'category' | 'team' | 'machineId' | 'required'
>;
const EMPTY: NewPosition = {
  cell: '',
  label: '',
  category: 'operator',
  team: 'production',
  machineId: null,
  required: {},
};

interface FieldProps {
  reply: Reply;
  draft: NewPosition;
  setDraft: (next: NewPosition) => void;
}

/** How many people the position needs in each shift. */
function Required({ reply, draft, setDraft }: FieldProps) {
  const { t } = useTranslation();
  return (
    <>
      {reply.shifts.map((s) => (
        <label key={s.code} className="v2-crud-field">
          {t('planner.settings.required', { shift: s.name })}
          <input
            type="number"
            min={0}
            max={20}
            value={draft.required[s.code] ?? 0}
            onChange={(e) =>
              setDraft({
                ...draft,
                required: { ...draft.required, [s.code]: Number(e.target.value) },
              })
            }
          />
        </label>
      ))}
    </>
  );
}

/** Role and team: a maintenance crew is a position of the maintenance team on the same board. */
function Kind({ draft, setDraft }: Omit<FieldProps, 'reply'>) {
  const { t } = useTranslation();
  return (
    <>
      <Segmented
        label={t('planner.filter.role')}
        options={POSITION_CATEGORIES.map((c) => ({ key: c, label: t(`planner.category.${c}`) }))}
        value={draft.category}
        onChange={(category) => setDraft({ ...draft, category })}
      />
      <Segmented
        label={t('planner.filter.team')}
        options={ROSTER_TEAMS.map((team) => ({ key: team, label: t(`planner.team.${team}`) }))}
        value={draft.team}
        onChange={(team) => setDraft({ ...draft, team })}
      />
    </>
  );
}

/** The machine (which fills in the name and the cell), then the cell and the name themselves. */
function Place({ reply, draft, setDraft }: FieldProps) {
  const { t } = useTranslation();
  const pick = (id: string) => {
    const machine = reply.machines.find((m) => m.id === id);
    setDraft({
      ...draft,
      machineId: machine?.id ?? null,
      label: machine?.code ?? draft.label,
      cell: machine?.cell ?? draft.cell,
    });
  };
  return (
    <>
      <SelectField
        label={t('planner.settings.machine')}
        all={t('planner.settings.machine.none')}
        value={draft.machineId ?? ''}
        options={reply.machines.map((m) => ({
          key: m.id,
          label: [m.code, m.cell].filter(Boolean).join(' · '),
        }))}
        onChange={pick}
      />
      <label className="v2-crud-field">
        {t('planner.filter.cell')}
        <input value={draft.cell} onChange={(e) => setDraft({ ...draft, cell: e.target.value })} />
      </label>
      <label className="v2-crud-field">
        {t('planner.col.position')}
        <input
          value={draft.label}
          onChange={(e) => setDraft({ ...draft, label: e.target.value })}
        />
      </label>
    </>
  );
}

/** His "+ Position": a machine of the plant's own list, or a post without one (a crew, a helper, a leader). */
export function PositionForm({ reply }: { reply: Reply }) {
  const { t } = useTranslation();
  const state = useSave();
  const [draft, setDraft] = useState<NewPosition>(EMPTY);
  const free = reply.machines.filter(
    (m) => m.needsPosition && !reply.positions.some((p) => p.machineId === m.id),
  );
  const add = async () => {
    if (await state.run(() => createPosition(draft))) setDraft(EMPTY);
  };
  return (
    <Panel
      title={t('planner.settings.position')}
      sub={t('planner.settings.position.sub', { n: free.length })}
    >
      <div className="v2-crud-form">
        <Place reply={reply} draft={draft} setDraft={setDraft} />
        <Kind draft={draft} setDraft={setDraft} />
        <Required reply={reply} draft={draft} setDraft={setDraft} />
        <Outcome state={state} />
        <div className="v2-crud-actions">
          <Button
            primary
            disabled={draft.cell.trim() === '' || draft.label.trim() === ''}
            onClick={() => void add()}
          >
            {t('planner.settings.add')}
          </Button>
        </div>
      </div>
    </Panel>
  );
}

/** Every position, with the switch his rows have: off keeps the row and takes its people off the board. */
export function PositionList({ reply }: { reply: Reply }) {
  const { t } = useTranslation();
  const state = useSave();
  return (
    <Panel title={t('planner.settings.positions', { n: reply.positions.length })} flush>
      <Outcome state={state} />
      <table className="v2-table">
        <tbody>
          {reply.positions.map((p) => (
            <tr key={p.id} className={p.active ? undefined : 'v2-planner-off'}>
              <th scope="row">
                {p.cell} · {p.label}
              </th>
              <td>{t(`planner.category.${p.category}`)}</td>
              <td>{t(`planner.team.${p.team}`)}</td>
              <td>
                {reply.shifts.map((s) => `${s.name}: ${p.required[s.code] ?? 0}`).join(' · ')}
              </td>
              <td>
                <Button
                  onClick={() => void state.run(() => updatePosition(p.id, { active: !p.active }))}
                >
                  {p.active ? t('planner.settings.off') : t('planner.settings.on')}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
