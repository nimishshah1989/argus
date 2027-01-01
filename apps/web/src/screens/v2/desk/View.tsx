/* eslint-disable i18next/no-literal-string -- prop values, ids and routes only; every visible string goes through the model's words */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { CommandAction, Ticket } from '../../../api.js';
import { Icon, type IconName } from '../../../ui/v2/icons.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { StatusPill } from '../../../ui/v2/status-pill.js';
import { Takeaway, type TakeawayData } from '../../../ui/v2/takeaway.js';
import type { ChipFilter } from '../../desk/openLists.js';
import type {
  CardBlock,
  CountTile,
  OpenCard,
  OpenModel,
  ReportCard,
  Segment,
  TaskCard,
  WorkKind,
} from './model.js';
import { CategoryPill, LatePill, RepeatMark } from '../plant-tasks/parts.js';
import { TASKS_PATH } from '../plant-tasks/paths.js';
import { timeLine } from '../../desk/openLists.js';
import { ListCard, PlainRow, TicketRow } from './parts.js';
import './elevate-desk.css';
import '../plant-tasks/plant-tasks.css';

export type OpenViewProps = {
  model: OpenModel;
  /** A quick button is disabled while a command sends. */
  pending: boolean;
  onFilter: (filter: ChipFilter) => void;
  onSegment: (segment: Segment) => void;
  /** The Work card's All / Plant tasks / Requests chips (ADR 0450). */
  onWorkKind?: (kind: WorkKind) => void;
  onQuick: (ticket: Ticket, action: CommandAction) => void;
  /** The production sign-off card, drawn under the counts; the Page passes it. */
  signoff?: ReactNode;
};

const TILE_ICON: Record<CountTile['id'], IconName> = {
  down: 'stop',
  waiting: 'pause',
  support: 'wrench',
  running: 'check',
};
const TILE_TONE: Record<CountTile['tone'], string> = {
  danger: 'loss',
  hold: 'decide',
  warning: 'risk',
  ok: 'gain',
};

/** The four counts (Down, Waiting, Support, Running OK) as kit tiles; each filters the lists, a second press shows all. */
function CountTiles({ model, onFilter }: Pick<OpenViewProps, 'model' | 'onFilter'>) {
  const { t } = useTranslation();
  const share = (n: number) => (model.fleet > 0 ? Math.min(1, n / model.fleet) : 0);
  return (
    <div role="group" aria-label={model.words.chips} className="v2-desk-counts">
      {model.counts.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={c.pressed}
          className="v2-card v2-desk-count"
          data-tone={TILE_TONE[c.tone]}
          onClick={() => onFilter(c.pressed ? '' : c.id)}
          title={
            model.fleet > 0 ? t('elw.desk.share', { n: c.value, total: model.fleet }) : undefined
          }
        >
          <Icon name={TILE_ICON[c.id]} size={16} />
          <span className="v2-kpi-value">{c.value}</span>
          <span className="v2-sub">{c.label}</span>
          {model.fleet > 0 ? (
            <span className="elw-share" aria-hidden="true">
              <span style={{ width: `${(share(c.value) * 100).toFixed(1)}%` }} />
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

/** The longest clock on the open lists: every row's clock bar is drawn against it (ADR 0147). */
function clockMax(model: OpenModel): number {
  const cards = [
    ...model.breakdowns.cards,
    ...(model.breakdowns.paused?.cards ?? []),
    ...model.work.cards,
  ];
  return Math.max(0, ...cards.map((c) => timeLine(c.ticket, model.now).minutes));
}

const takeaway = (line: TakeawayData | null | undefined) =>
  line ? <Takeaway data={line} /> : null;

/** The rows of a list, or its empty sentence. */
function Rows<C>({ block, row }: { block: CardBlock<C>; row: (c: C) => ReactNode }) {
  if (block.cards.length === 0) return <p className="v2-sub">{block.empty}</p>;
  return <ul className="v2-desk-rows">{block.cards.map(row)}</ul>;
}

function OpenRow({
  c,
  model,
  pending,
  onQuick,
}: { c: OpenCard } & Pick<OpenViewProps, 'model' | 'pending' | 'onQuick'>) {
  return (
    <TicketRow
      key={c.ticket.id}
      ticket={c.ticket}
      now={model.now}
      machine={c.machine}
      names={model.names}
      quick={c.quick}
      pending={pending}
      onQuick={onQuick}
      longest={c.longest ? model.words.longest : undefined}
      clockMax={clockMax(model)}
      {...(c.task ? { lines: { kind: c.task.kind, who: c.task.who } } : {})}
      tags={
        c.task ? (
          <>
            {c.task.late ? <LatePill /> : null}
            <CategoryPill label={c.task.category} />
            {c.task.repeats ? <RepeatMark /> : null}
          </>
        ) : undefined
      }
    />
  );
}

function TaskRow({ c }: { c: TaskCard }) {
  return (
    <PlainRow
      key={c.ticket.id}
      id={c.ticket.id}
      title={c.machine}
      lines={[c.ticket.ref, c.ticket.problem, c.meta]}
      time={c.line}
      status={<StatusPill group="task" id={c.state} />}
    />
  );
}

function ReportRow({ c, fill }: { c: ReportCard; fill: string }) {
  return (
    <PlainRow
      key={c.ticket.id}
      id={c.ticket.id}
      title={c.machine}
      lines={[c.ticket.ref, c.ticket.problem, c.meta]}
      status={<StatusPill group="report" id="needs_report" />}
      action={
        <Link to={`/desk/${c.ticket.id}`} className="v2-btn v2-btn-ghost">
          {fill}
        </Link>
      }
    />
  );
}

/**
 * The three lists, Breakdowns (with its paused "Waiting" list), Tasks and Work. A phone shows the chosen segment's list
 * only, as the phone app does; a wide screen shows all three side by side and needs no segments (Nimish, 21 Dec).
 */
function Queues(props: OpenViewProps) {
  const { model } = props;
  const row = (c: OpenCard) => <OpenRow key={c.ticket.id} c={c} {...props} />;
  const title = (id: string) => model.segments.find((s) => s.id === id)?.label ?? '';
  const chosen = (id: string) => model.segment === id;
  const { paused } = model.breakdowns;
  return (
    <div className="v2-desk-queues">
      <div className="v2-desk-queue" data-chosen={chosen('breakdowns')}>
        <ListCard title={title('breakdowns')} sub={model.breakdowns.hint}>
          {takeaway(model.takeaways['desk.breakdowns'])}
          <Rows block={model.breakdowns} row={row} />
        </ListCard>
        {paused ? (
          <section aria-label={model.words.waiting} className="v2-card v2-pad v2-stack">
            <h2 className="v2-h2">{paused.heading}</h2>
            <ul className="v2-desk-rows">{paused.cards.map(row)}</ul>
          </section>
        ) : null}
      </div>
      <div className="v2-desk-queue" data-chosen={chosen('tasks')}>
        <ListCard title={title('tasks')} sub={model.tasks.hint}>
          {takeaway(model.takeaways['desk.tasks'])}
          <div data-testid="tasks-tab">
            <Rows block={model.tasks} row={(c) => <TaskRow key={c.ticket.id} c={c} />} />
          </div>
        </ListCard>
      </div>
      <div className="v2-desk-queue" data-chosen={chosen('work')}>
        <ListCard title={title('work')} sub={model.work.hint}>
          <WorkChips model={model} onWorkKind={props.onWorkKind} />
          <Rows block={model.work} row={row} />
          {model.work.seeAll ? (
            <div className="v2-ptask-card-foot">
              <Link to={TASKS_PATH} className="v2-btn v2-btn-ghost v2-btn-small">
                {model.work.seeAll}
                <Icon name="chevronRight" size={16} />
              </Link>
            </div>
          ) : null}
        </ListCard>
      </div>
    </div>
  );
}

/** All / Plant tasks / Requests on the Work card, once the plant has an open plant task (ADR 0450). */
function WorkChips({ model, onWorkKind }: Pick<OpenViewProps, 'model' | 'onWorkKind'>) {
  const chips = model.work.chips;
  if (!chips || !onWorkKind) return null;
  return (
    <div className="v2-ptask-chips">
      <Segmented
        label={model.words.workKinds}
        options={chips.map((c) => ({ key: c.id, label: c.label }))}
        value={chips.find((c) => c.pressed)?.id ?? 'all'}
        onChange={onWorkKind}
      />
    </div>
  );
}

function NeedsReport({ model }: Pick<OpenViewProps, 'model'>) {
  const block = model.needsReport;
  if (!block) return null;
  return (
    <section aria-label={model.words.needsReport} className="v2-card v2-pad v2-stack">
      <h2 className="v2-h2">{block.heading}</h2>
      <p className="v2-sub">{block.hint}</p>
      <ul className="v2-desk-rows">
        {block.cards.map((c) => (
          <ReportRow key={c.ticket.id} c={c} fill={model.words.fillReport} />
        ))}
      </ul>
    </section>
  );
}

/**
 * The Open tab (S28): the counts with their filter line, production sign-off, Team now, the Breakdowns / Tasks /
 * Work segments with the chosen list (rows with one quick button each), Waiting, and Closed without a report.
 */
export function OpenView(props: OpenViewProps): ReactNode {
  const { model, onSegment, signoff } = props;
  return (
    <>
      <CountTiles model={model} onFilter={props.onFilter} />
      {model.showing ? (
        <p role="status" className="v2-lede">
          {model.showing}
        </p>
      ) : null}
      {signoff}
      <Link to="/desk/team" className="v2-card v2-desk-team">
        <Icon name="people" size={18} />
        <span className="v2-desk-main">{model.teamNow}</span>
        <Icon name="chevronRight" size={16} />
      </Link>
      <div className="v2-desk-segments">
        <Segmented
          label={model.words.segments}
          options={model.segments.map((s) => ({ key: s.id, label: s.label }))}
          value={model.segment}
          onChange={onSegment}
        />
      </div>
      <Queues {...props} />
      <NeedsReport model={model} />
    </>
  );
}
