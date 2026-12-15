/* eslint-disable i18next/no-literal-string -- class names, keys and option values only; every visible word goes through t() */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { comparePlans, rotate, type Placement } from '@uptimo/domain/roster';
import type { PlannerChangesReply, PlannerPlan } from '@uptimo/shared';
import { formatDateTime } from '../../../components/format.js';
import { Button } from '../../../ui/v2/button.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import {
  BOARD_KEY,
  PLANS_KEY,
  deletePlan,
  getPlan,
  getPlans,
  loadPlan,
  planStep,
  savePlan,
} from './api.js';
import { toBoard, type Reply } from './model.js';

interface Props {
  reply: Reply;
  /** Replace the whole board (a rotation); null for a login that may not edit. */
  apply: ((placements: Placement[]) => void) | null;
  /** A plan the server put on the board: its undo joins the list. */
  took: (reply: PlannerChangesReply) => void;
}

function useRun() {
  const client = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>): Promise<void> => {
    setProblem(null);
    try {
      await work();
      await client.invalidateQueries({ queryKey: PLANS_KEY });
      await client.invalidateQueries({ queryKey: BOARD_KEY });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  return { problem, run };
}

/** Save the board as a plan; with both days, as the plan for that period, which an approver can then lock. */
function SaveForm({ reply }: { reply: Reply }) {
  const { t } = useTranslation();
  const { problem, run } = useRun();
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const save = (approve: boolean) =>
    run(async () => {
      await savePlan({ name, approve, validFrom: from || null, validTo: to || null });
      setName('');
    });
  const ready = name.trim() !== '' && (from === '') === (to === '') && (from === '' || from <= to);
  return (
    <Panel title={t('planner.plans.save.title')} sub={t('planner.plans.save.sub')}>
      <div className="v2-crud-form">
        <label className="v2-crud-field">
          {t('planner.plans.name')}
          <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="v2-crud-field">
          {t('planner.plans.from')}
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="v2-crud-field">
          {t('planner.plans.to')}
          <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
        {problem ? <Notice tone="loss" title={problem} /> : null}
        <div className="v2-crud-actions">
          {reply.may.edit ? (
            <Button disabled={!ready} onClick={() => void save(false)}>
              {t('planner.plans.save')}
            </Button>
          ) : null}
          {reply.may.approve ? (
            <Button primary disabled={!ready} onClick={() => void save(true)}>
              {t('planner.plans.approve.board')}
            </Button>
          ) : null}
        </div>
      </div>
    </Panel>
  );
}

/** "Current roster vs this plan": what the board has that the plan does not, and the other way round. */
function Compare({ reply, id }: { reply: Reply; id: string }) {
  const { t } = useTranslation();
  const plan = useQuery({ queryKey: ['planner', 'plan', id], queryFn: () => getPlan(id) });
  if (!plan.data) return <p role="status">{t('planner.loading')}</p>;
  const diff = comparePlans(reply.placements, plan.data.placements);
  const same = diff.added.length + diff.removed.length + diff.hoursChanged.length === 0;
  return (
    <Notice
      tone={same ? 'plan' : 'neutral'}
      title={
        same
          ? t('planner.compare.same', { name: plan.data.name })
          : t('planner.compare.diff', {
              name: plan.data.name,
              added: diff.added.length,
              removed: diff.removed.length,
              hours: diff.hoursChanged.length,
            })
      }
    />
  );
}

interface ActionProps {
  plan: PlannerPlan;
  props: Props;
  run: (work: () => Promise<unknown>) => Promise<void>;
  onCompare: () => void;
}

/** What this login may do with a saved plan. A locked plan can only be compared, loaded or unlocked. */
function PlanActions({ plan, props, run, onCompare }: ActionProps) {
  const { t } = useTranslation();
  const { may } = props.reply;
  const locked = plan.lockedAt !== null;
  const canLock = may.approve && plan.approvedAt !== null && plan.validFrom !== null;
  return (
    <td className="v2-crud-row-actions">
      <Button onClick={onCompare}>{t('planner.plans.compare')}</Button>
      {may.edit ? (
        <Button onClick={() => void run(async () => props.took(await loadPlan(plan.id)))}>
          {t('planner.plans.load')}
        </Button>
      ) : null}
      {may.approve && !plan.approvedAt ? (
        <Button onClick={() => void run(() => planStep(plan.id, 'approve'))}>
          {t('planner.plans.approve')}
        </Button>
      ) : null}
      {canLock ? (
        <Button onClick={() => void run(() => planStep(plan.id, locked ? 'unlock' : 'lock'))}>
          {locked ? t('planner.plans.unlock') : t('planner.plans.lock')}
        </Button>
      ) : null}
      {may.edit && !locked ? (
        <Button onClick={() => void run(() => deletePlan(plan.id))}>
          {t('planner.plans.delete')}
        </Button>
      ) : null}
    </td>
  );
}

function PlanRow({
  plan,
  props,
  onCompare,
}: {
  plan: PlannerPlan;
  props: Props;
  onCompare: () => void;
}) {
  const { t } = useTranslation();
  const { problem, run } = useRun();
  const locked = plan.lockedAt !== null;
  const period = plan.validFrom ? `${plan.validFrom} – ${plan.validTo}` : '';
  return (
    <tr>
      <th scope="row">
        {plan.name}
        <span className="v2-sub">
          {[plan.takenBy, formatDateTime(plan.createdAt)].filter(Boolean).join(' · ')}
        </span>
        {problem ? <Notice tone="loss" title={problem} /> : null}
      </th>
      <td>{plan.summary ? `${plan.summary.coveredPercent}%` : ''}</td>
      <td>{plan.summary?.people ?? ''}</td>
      <td>
        {plan.approvedAt ? (
          <KeyPill
            text={t('planner.plans.approvedBy', { name: plan.approvedBy ?? '' })}
            tone="gain"
          />
        ) : null}
        {locked ? <KeyPill text={t('planner.plans.locked')} tone="decide" /> : null}
      </td>
      <td>{period}</td>
      <PlanActions plan={plan} props={props} run={run} onCompare={onCompare} />
    </tr>
  );
}

function PlanList({ props }: { props: Props }) {
  const { t } = useTranslation();
  const plans = useQuery({ queryKey: PLANS_KEY, queryFn: getPlans });
  const [comparing, setComparing] = useState<string | null>(null);
  const heads = ['plan', 'covered', 'people', 'state', 'period'] as const;
  return (
    <Panel title={t('planner.plans.title')} sub={t('planner.plans.sub')} flush>
      {comparing ? <Compare reply={props.reply} id={comparing} /> : null}
      {plans.data?.length === 0 ? <p className="v2-no-results">{t('planner.plans.none')}</p> : null}
      {plans.data?.length ? (
        <table className="v2-table">
          <thead>
            <tr>
              {heads.map((h) => (
                <th key={h} scope="col">
                  {t(`planner.plans.col.${h}`)}
                </th>
              ))}
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {plans.data.map((plan) => (
              <PlanRow
                key={plan.id}
                plan={plan}
                props={props}
                onCompare={() => setComparing(plan.id)}
              />
            ))}
          </tbody>
        </table>
      ) : null}
    </Panel>
  );
}

/** Shift rotation, after his: everyone moves to the next shift on the same position; the preview says who stays. */
function Rotation({ reply, apply }: Pick<Props, 'reply' | 'apply'>) {
  const { t } = useTranslation();
  const [direction, setDirection] = useState<'forward' | 'backward'>('forward');
  const [includeStaff, setIncludeStaff] = useState(false);
  const turn = useMemo(
    () =>
      rotate(toBoard(reply), {
        cells: [],
        direction: direction === 'forward' ? 1 : -1,
        includeStaff,
      }),
    [reply, direction, includeStaff],
  );
  return (
    <Panel title={t('planner.rotation.title')} sub={t('planner.rotation.sub')}>
      <div className="v2-crud-form">
        <Segmented
          label={t('planner.rotation.direction')}
          options={[
            { key: 'forward', label: t('planner.rotation.forward') },
            { key: 'backward', label: t('planner.rotation.backward') },
          ]}
          value={direction}
          onChange={setDirection}
        />
        <label className="v2-switch">
          <input
            type="checkbox"
            checked={includeStaff}
            onChange={(e) => setIncludeStaff(e.target.checked)}
          />
          {t('planner.rotation.staff')}
        </label>
        <p>{t('planner.rotation.preview', { ...turn })}</p>
        {apply ? (
          <div className="v2-crud-actions">
            <Button primary disabled={turn.moved === 0} onClick={() => apply(turn.placements)}>
              {t('planner.rotation.apply')}
            </Button>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

/** The Plans and rotation tab: save, compare, load, approve and lock plans; rotate the shifts. */
export function PlansTab(props: Props) {
  return (
    <>
      {props.reply.may.edit || props.reply.may.approve ? <SaveForm reply={props.reply} /> : null}
      <PlanList props={props} />
      <Rotation reply={props.reply} apply={props.apply} />
    </>
  );
}
