import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  coveredPercent,
  gapRows,
  planMetrics,
  smartPlan,
  unplacedPeople,
  type Placement,
  type PlanMetrics,
} from '@uptimo/domain/roster';
import { Button } from '../../../ui/v2/button.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { checkGroups, checkSubject, overtimeRows, toBoard, type Reply } from './model.js';

const OPTIONS = [
  { key: 'base', longPairs: false, twoMachines: false },
  { key: 'long', longPairs: true, twoMachines: false },
  { key: 'two', longPairs: false, twoMachines: true },
  { key: 'both', longPairs: true, twoMachines: true },
] as const;

function MetricCells({ m }: { m: PlanMetrics }) {
  return (
    <>
      <td>{coveredPercent(m.hours)}%</td>
      <td>{m.hours.planned}</td>
      <td>{m.hours.vacant}</td>
      <td>{m.people}</td>
      <td>{m.stretches}</td>
      <td>{m.twoMachineShifts}</td>
      <td>{m.beyondAgreed}</td>
    </>
  );
}

/**
 * The Smart plan tab, after his: the board as it stands against four plans the rules can make (people stay in their
 * cell and machine group; 12 hour pairs and two machines only for people who agreed). Applying one replaces the
 * board in one step, and Undo puts it back.
 */
export function SmartPlanTab({
  reply,
  apply,
}: {
  reply: Reply;
  apply: ((placements: Placement[]) => void) | null;
}) {
  const { t } = useTranslation();
  const rows = useMemo(() => {
    const board = toBoard(reply);
    return {
      now: planMetrics(board),
      plans: OPTIONS.map((o) => {
        const plan = smartPlan(board, o);
        return { key: o.key, plan, metrics: planMetrics(board, plan.placements) };
      }),
    };
  }, [reply]);
  const heads = ['covered', 'planned', 'vacant', 'people', 'stretches', 'two', 'beyond'] as const;
  return (
    <Panel title={t('planner.smart.title')} sub={t('planner.smart.sub')} flush>
      <table className="v2-table">
        <thead>
          <tr>
            <th scope="col">{t('planner.smart.plan')}</th>
            {heads.map((h) => (
              <th key={h} scope="col">
                {t(`planner.smart.col.${h}`)}
              </th>
            ))}
            <th scope="col" />
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{t('planner.smart.now')}</th>
            <MetricCells m={rows.now} />
            <td />
          </tr>
          {rows.plans.map(({ key, plan, metrics }) => (
            <tr key={key}>
              <th scope="row">
                {t(`planner.smart.option.${key}`)}
                <span className="v2-sub">
                  {t('planner.smart.surplus', { n: plan.surplus.length })}
                </span>
              </th>
              <MetricCells m={metrics} />
              <td>
                {apply ? (
                  <Button onClick={() => apply(plan.placements)}>{t('planner.smart.apply')}</Button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

/** Need, placed and vacant per cell and shift. */
function GapsPanel({ reply }: { reply: Reply }) {
  const { t } = useTranslation();
  const gaps = useMemo(() => gapRows(toBoard(reply)), [reply]);
  return (
    <Panel title={t('planner.gaps.title')} sub={t('planner.gaps.sub')} flush>
      <table className="v2-table">
        <thead>
          <tr>
            <th scope="col">{t('planner.filter.cell')}</th>
            <th scope="col">{t('planner.gaps.positions')}</th>
            {reply.shifts.map((s) => (
              <th key={s.code} scope="col">
                {t('planner.gaps.shift', { name: s.name })}
              </th>
            ))}
            <th scope="col">{t('planner.gaps.vacant')}</th>
          </tr>
        </thead>
        <tbody>
          {gaps.map((row) => (
            <tr key={row.cell}>
              <th scope="row">{row.cell}</th>
              <td>{row.positions}</td>
              {row.shifts.map((s) => (
                <td key={s.shiftCode}>{t('planner.gaps.cell', s)}</td>
              ))}
              <td>{row.vacant}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {gaps.length === 0 ? <p className="v2-no-results">{t('planner.gaps.none')}</p> : null}
    </Panel>
  );
}

/** Planned overtime against the limit agreed for each team: the maintenance crew's as well as production's. */
function OvertimePanel({ reply }: { reply: Reply }) {
  const { t } = useTranslation();
  const overtime = useMemo(() => overtimeRows(reply), [reply]);
  return (
    <Panel
      title={t('planner.overtime.title')}
      sub={t('planner.overtime.sub', { days: reply.rules.daysPerWeek })}
      flush
    >
      {overtime.length === 0 ? (
        <p className="v2-no-results">{t('planner.overtime.none')}</p>
      ) : (
        <table className="v2-table">
          <thead>
            <tr>
              <th scope="col">{t('planner.col.person')}</th>
              <th scope="col">{t('planner.filter.team')}</th>
              <th scope="col">{t('planner.overtime.day')}</th>
              <th scope="col">{t('planner.overtime.week')}</th>
              <th scope="col">{t('planner.overtime.limit')}</th>
            </tr>
          </thead>
          <tbody>
            {overtime.map((row) => (
              <tr key={row.personId}>
                <th scope="row">{row.name}</th>
                <td>{t(`planner.team.${row.team}`)}</td>
                <td>{row.hoursPerDay}</td>
                <td>{row.overtimePerWeek}</td>
                <td>
                  {row.weeklyLimit === null ? (
                    t('planner.overtime.noLimit')
                  ) : (
                    <KeyPill
                      text={t('planner.overtime.of', { limit: row.weeklyLimit })}
                      tone={row.overLimit ? 'loss' : 'gain'}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function UnplacedPanel({ reply }: { reply: Reply }) {
  const { t } = useTranslation();
  const free = useMemo(() => new Set(unplacedPeople(toBoard(reply))), [reply]);
  const unplaced = reply.people.filter((p) => free.has(p.id));
  return (
    <Panel
      title={t('planner.unplaced.title', { n: unplaced.length })}
      sub={t('planner.unplaced.sub')}
    >
      <ul className="v2-chips">
        {unplaced.map((p) => (
          <li key={p.id} className="v2-chip">
            {[p.name, p.cell].filter(Boolean).join(' · ')}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** The Gaps tab: need, placed and vacant per cell and shift, planned overtime, and the people who stand nowhere. */
export function GapsTab({ reply }: { reply: Reply }) {
  return (
    <>
      <GapsPanel reply={reply} />
      <OvertimePanel reply={reply} />
      <UnplacedPanel reply={reply} />
    </>
  );
}

/** A check's lines; a count-only check (no home cell) has none, so it draws no empty bullets. Short names sit in columns. */
function CheckLines({ lines }: { lines: string[] }) {
  const shown = lines.filter((line) => line.trim() !== '');
  if (shown.length === 0) return null;
  const short = shown.every((line) => line.length <= 28);
  return (
    <ul className="v2-planner-checks" data-short={short ? '' : undefined}>
      {shown.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  );
}

const TONE = { error: 'loss', warning: 'risk', info: 'neutral' } as const;

/** The Checks tab: everything on the board somebody should look at, the most serious first. */
export function ChecksTab({ reply }: { reply: Reply }) {
  const { t } = useTranslation();
  const groups = useMemo(() => checkGroups(reply), [reply]);
  if (groups.length === 0) return <Notice tone="plan" title={t('planner.checks.none')} />;
  return (
    <>
      {groups.map((group) => (
        <Panel
          key={group.type}
          title={t(`planner.check.${group.type}`)}
          sub={t(`planner.check.${group.type}.sub`)}
          aside={<KeyPill text={String(group.items.length)} tone={TONE[group.severity]} />}
        >
          <CheckLines
            lines={group.items.map(
              (check) =>
                checkSubject(reply, check) +
                (check.value !== undefined && check.limit !== undefined
                  ? ` · ${t('planner.check.of', { value: check.value, limit: check.limit })}`
                  : ''),
            )}
          />
        </Panel>
      ))}
    </>
  );
}
