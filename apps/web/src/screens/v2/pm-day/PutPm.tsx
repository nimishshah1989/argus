import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ActorContext } from '@uptimo/domain';
import { canPlanPm } from '@uptimo/domain/pm-lifecycle';
import { getConfig } from '../../../api.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { SearchSelect, type SearchOption } from '../../../ui/v2/search-select.js';
import { addPmDate, LIST_KEY, movePmDate } from '../pm-dates/api.js';
import type { MoveHere, T } from './model.js';

/** One picker and its button. After it lands the field is empty again and a line says what changed. */
function PickForm({
  label,
  empty,
  submit,
  options,
  send,
  t,
}: {
  label: string;
  empty: string;
  submit: string;
  options: SearchOption[];
  /** Does it, and returns the line that says so. */
  send: (value: string) => Promise<string>;
  t: T;
}): ReactNode {
  const id = useId();
  const client = useQueryClient();
  const [value, setValue] = useState('');
  const run = useMutation({
    mutationFn: send,
    onSuccess: async () => {
      setValue('');
      await client.invalidateQueries({ queryKey: LIST_KEY });
    },
  });
  const go = (event: FormEvent) => {
    event.preventDefault();
    if (value) run.mutate(value);
  };
  return (
    <form className="v2-pday-form" onSubmit={go} aria-label={label}>
      <div className="v2-crud-field">
        <label htmlFor={id}>{label}</label>
        <SearchSelect
          id={id}
          value={value}
          options={options}
          onChange={setValue}
          empty={empty}
          noMatch={t('pmday.noMatch')}
        />
      </div>
      <button type="submit" className="v2-btn" disabled={!value || run.isPending}>
        {submit}
      </button>
      {run.data ? (
        <p className="v2-sub" role="status">
          {run.data}
        </p>
      ) : null}
      <ErrorNotice error={run.error instanceof Error ? run.error.message : ''} />
    </form>
  );
}

/** The machines a new PM can go on, by code in number order; one that already has a PM this day is not offered. */
function useMachines(onDay: ReadonlySet<string>): SearchOption[] {
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  return (config.data?.machines ?? [])
    .filter((m) => !onDay.has(m.id))
    .map((m) => ({ value: m.id, label: m.code }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
}

interface Props {
  day: string;
  dayText: (day: string) => string;
  actor: ActorContext;
  moves: MoveHere[];
  /** The machines that already have a PM this day. */
  onDay: ReadonlySet<string>;
  t: T;
}

function AddHere({ day, dayText, onDay, t }: Props) {
  const machines = useMachines(onDay);
  return (
    <PickForm
      label={t('pmday.add.label')}
      empty={t('pmday.add.pick')}
      submit={t('pmday.add.submit', { day: dayText(day) })}
      options={machines}
      send={async (machineId) => {
        const made = await addPmDate(machineId, day);
        return t('pmday.add.done', { machine: made.machineCode, day: dayText(made.plannedOn) });
      }}
      t={t}
    />
  );
}

function BringHere({ day, dayText, moves, t }: Props) {
  const options = moves.map(({ item }) => ({
    value: item.id,
    label: t('pmday.move.option', { machine: item.machineCode, day: dayText(item.plannedOn) }),
  }));
  return (
    <PickForm
      label={t('pmday.move.label')}
      empty={t('pmday.move.pick')}
      submit={t('pmday.move.submit', { day: dayText(day) })}
      options={options}
      send={async (id) => {
        const chosen = moves.find((one) => one.item.id === id)!;
        const moved = await movePmDate(id, chosen.command, { plannedOn: day });
        return t('pmday.move.done', { machine: moved.machineCode, day: dayText(moved.plannedOn) });
      }}
      t={t}
    />
  );
}

/** "Put a PM on this day": a new one for a machine, or one already planned on another day. */
export function PutPm(props: Props) {
  const { actor, moves, t } = props;
  const plans = canPlanPm(actor);
  if (!plans && moves.length === 0) return null;
  return (
    <Panel title={t('pmday.plan.title')} sub={t('pmday.plan.sub')}>
      <div className="v2-pday-forms">
        {plans ? <AddHere {...props} /> : null}
        {moves.length > 0 ? <BringHere {...props} /> : null}
      </div>
    </Panel>
  );
}
