/* eslint-disable i18next/no-literal-string -- typed keys only; every visible word comes from the model */
import { Link, useSearchParams } from 'react-router-dom';
import { BackButton } from '../../../ui/v2/back-button.js';
import { Button } from '../../../ui/v2/button.js';
import { SourceLine } from '../../../ui/v2/domain/detail-parts.js';
import { EngineTable } from '../../../ui/v2/domain/engine-table.js';
import { FactList } from '../../../ui/v2/domain/fact-list.js';
import { DrillOpenContext, type Drill } from '../../../ui/v2/drill.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { KpiCard } from '../../../ui/v2/kpi-card.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Row } from '../../../ui/v2/row.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { Verdict } from '../../../ui/v2/verdict.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useContext, useState } from 'react';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import { DiagnosisCard } from '../ticket/parts/DiagnosisCard.js';
import { CopyNameplate } from './CopyNameplate.js';
import { ProgramCheckLink } from './ProgramCheckLink.js';
import { RecordChange } from './RecordChange.js';
import {
  hasFigures,
  type FitModel,
  type MachineModel,
  type MachinePageModel,
  type TaskRow,
} from './model.js';
import { shownRef } from '../ticket-ref.js';

/** The way to the rows behind a block, in the block's head. */
function SeeRows({ drill, label }: { drill?: Drill; label: string }) {
  const open = useContext(DrillOpenContext);
  return drill ? <Button onClick={() => open(drill)}>{label}</Button> : null;
}

/** Who the machine is and how it is right now, in one line: its code, its type, its cell, its status. */
function Identity({ model }: { model: MachineModel }) {
  const { machine, status } = model;
  return (
    <div className="v2-row v2-gap-8">
      <EntityChip {...machine.chip} />
      <span className="v2-sub">{machine.type}</span>
      {machine.cell ? <EntityChip {...machine.cell} /> : null}
      {status ? (
        <KeyPill
          text={status.text}
          tone={status.tone}
          {...(status.tone === 'loss' ? { icon: 'alert' as const } : {})}
        />
      ) : null}
      {status?.ticket ? (
        <Link to={status.ticket.href} className="v2-link">
          {shownRef(status.ticket.ref)}
        </Link>
      ) : null}
    </div>
  );
}

function Fit({ fit }: { fit: FitModel }) {
  return (
    <div className="v2-stack v2-gap-8">
      {fit.heading ? <h3 className="v2-h3">{fit.heading}</h3> : null}
      {fit.figures.length > 0 ? <FactList facts={fit.figures} /> : null}
      {fit.lines.map((line) => (
        <p key={line} className="v2-sub">
          {line}
        </p>
      ))}
      {fit.trend ? (
        <p className="v2-sub">
          <strong>{fit.trend.word}</strong> <span>{fit.trend.slope}</span>
        </p>
      ) : null}
    </div>
  );
}

function Task({ row }: { row: TaskRow }) {
  return (
    <li className="v2-item">
      <div className="v2-row v2-gap-8">
        <Link to={row.href} className="v2-link">
          {shownRef(row.ref)}
        </Link>
        <KeyPill text={row.status} tone="neutral" />
        {row.overdue ? <KeyPill text={row.overdue} tone="loss" icon="alert" /> : null}
      </div>
      <p>{row.problem}</p>
      {row.scheduled ? <p className="v2-sub">{row.scheduled}</p> : null}
    </li>
  );
}

function TaskList({ title, empty, rows }: { title: string; empty: string; rows: TaskRow[] }) {
  return (
    <div className="v2-stack">
      <h3 className="v2-h3">{title}</h3>
      {rows.length === 0 ? (
        <p className="v2-sub">{empty}</p>
      ) : (
        <ul className="v2-list">
          {rows.map((row) => (
            <Task key={row.id} row={row} />
          ))}
        </ul>
      )}
    </div>
  );
}

type MachineViewProps = {
  model: MachineModel;
  nav: NavItem[];
  title: string;
  /** The maintenance head or admin is signed in: "Record a change" shows (wireframe S31). */
  canRecordChange?: boolean;
  /** The machine's chat (ADR 0156), between its open work and its history. */
  chat?: React.ReactNode;
  /** Its PM plan, AMC, warranty and legal compliance (Bhaven's review rows 44 and 45), above the parts it uses. */
  records?: React.ReactNode | ((onDrawer: (drawer: DrawerSpec | null) => void) => React.ReactNode);
};

/** The records block, handed the page's full-page opener when it asks for one (a PM date opens over the machine). */
const recordsOf = (
  records: MachineViewProps['records'],
  onDrawer: (drawer: DrawerSpec | null) => void,
): React.ReactNode => (typeof records === 'function' ? records(onDrawer) : records);

/** Where Back goes when the machine page was opened from a link with no page behind it. */
const REGISTER_PATH = '/analytics/machines?screen=registers';

/** Parked blocks (Park for later): a machine's address with `?park=tasks` or `?park=reliability` shows them again. */
export const PARK_PARAM = 'park';
export const PARK_TASKS = 'tasks';
export const PARK_RELIABILITY = 'reliability';

/**
 * One machine's page, in the order the plant's old tool taught the floor (ADR 0085): who it is and how it is right now,
 * what is open on it, every breakdown it has had, its PM, the parts it uses, who has worked on it, and then the analysis.
 * A login that does not read analytics sees the work alone. A chip opens that thing; the machine itself is this page.
 */
export function MachineView({
  model,
  nav,
  title,
  canRecordChange = false,
  chat,
  records,
}: MachineViewProps) {
  const [drawer, setDrawer] = useState<DrawerSpec | null>(null);
  const [params] = useSearchParams();
  const parked = params.get(PARK_PARAM);
  const full = hasFigures(model) ? model : null;
  return (
    <EntityShell nav={nav} title={title} drawer={drawer}>
      <BackButton home={REGISTER_PATH} />
      <Identity model={model} />
      {canRecordChange ? (
        <RecordChange
          machineId={model.machine.id}
          code={model.machine.code}
          timeZone={model.timeZone}
          onDrawer={setDrawer}
        />
      ) : null}
      {full ? <Nameplate model={full} /> : null}
      {recordsOf(records, setDrawer)}
      {full ? <Upkeep model={full} /> : null}
      {parked === PARK_TASKS ? <OpenTasks model={model} /> : null}
      {full && parked === PARK_RELIABILITY ? <Reliability model={full} /> : null}
      {full ? <Analysis model={full} /> : null}
      <Panel title={model.people.title}>
        {model.people.table ? (
          // Its short table fills the card like the breakdown history under it (design sweep, 29 Dec).
          <div className="v2-mach-people">
            <EngineTable table={model.people.table} />
          </div>
        ) : (
          <p className="v2-sub">{model.people.none}</p>
        )}
      </Panel>
      {chat}
      <BreakdownSummary model={model} />
      {model.source ? <SourceLine text={model.source} /> : null}
    </EntityShell>
  );
}

/**
 * The nameplate first (Bhaven's review rows 41 to 43): the facts, the button that copies them for an OEM, and one row
 * of key figures. No breakdown line above it.
 */
function Nameplate({ model }: { model: MachinePageModel }) {
  const { nameplate } = model;
  return (
    <>
      <Panel
        title={nameplate.title}
        aside={<SeeRows drill={nameplate.drill} label={model.words.seeRows} />}
      >
        {nameplate.facts.length > 0 ? (
          <>
            <FactList facts={nameplate.facts} />
            <CopyNameplate
              title={`${model.machine.code} · ${nameplate.title}`}
              facts={nameplate.facts}
            />
          </>
        ) : (
          <p className="v2-sub">{nameplate.none}</p>
        )}
        <ProgramCheckLink id={model.machine.id} type={model.machine.type} />
      </Panel>
      <Row cols={4}>
        {model.keyFigures.map((kpi) => (
          <KpiCard key={kpi.id} kpi={kpi} />
        ))}
      </Row>
    </>
  );
}

/** The machine's breakdowns, last on the page (row 48): the sentence, an open breakdown's diagnosis, every stop. */
function BreakdownSummary({ model }: { model: MachineModel }) {
  const full = hasFigures(model) ? model : null;
  return (
    <>
      {full ? <Verdict verdict={full.verdict} whyLabel={full.words.why} /> : null}
      {model.breakdown ? (
        <DiagnosisCard ticketId={model.breakdown.ticketId} forRef={model.breakdown} />
      ) : null}
      <History model={model} />
    </>
  );
}

/** Its open tasks and PM jobs: off the page since Bhaven's review row 43, kept whole behind `?park=tasks`. */
function OpenTasks({ model }: { model: MachineModel }) {
  const tasks = model.takeaways['machine.tasks'];
  return (
    <Panel title={model.tasks.title} sub={model.tasks.asOf}>
      {tasks ? <Takeaway data={tasks} /> : null}
      {/* unreadable tickets: the takeaway already says so */}
      {model.tasks.unavailable ? null : (
        <Row>
          <TaskList {...model.tasks.open} />
          <TaskList {...model.tasks.pm} />
        </Row>
      )}
    </Panel>
  );
}

/** Every breakdown the machine has had, the longest stop first; the full page adds the engine's summary above it. */
function History({ model }: { model: MachineModel }) {
  const { history } = model;
  const summary = hasFigures(model) ? model.breakdowns : null;
  return (
    <Panel
      title={history.title}
      aside={<SeeRows drill={summary?.drill} label={model.words.seeRows} />}
    >
      {summary ? (
        <div className="v2-stack v2-gap-8">
          <h3 className="v2-h3">{summary.title}</h3>
          <FactList facts={summary.facts} />
        </div>
      ) : null}
      {history.table ? (
        <EngineTable table={history.table} />
      ) : (
        <p className="v2-sub">{history.unavailable ?? history.none}</p>
      )}
      {history.capped ? <p className="v2-sub">{history.capped}</p> : null}
    </Panel>
  );
}

/** Its preventive maintenance and the parts it uses. */
function Upkeep({ model }: { model: MachinePageModel }) {
  const rows = (drill?: Drill) => <SeeRows drill={drill} label={model.words.seeRows} />;
  const spares = model.takeaways['machine.spares'];
  return (
    <Row>
      <Panel title={model.pm.title} aside={rows(model.pm.drill)}>
        <FactList facts={model.pm.facts} />
      </Panel>
      <Panel title={model.spares.title} aside={rows(model.spares.drill)}>
        {model.spares.table ? (
          <>
            <p className="v2-sub">{model.spares.ranked}</p>
            <EngineTable table={model.spares.table} />
            {model.spares.topLine ? <p className="v2-sub">{model.spares.topLine}</p> : null}
          </>
        ) : (
          // with a table, the table draws its own takeaway from its declared measure; without one, the takeaway carries the note
          spares && <Takeaway data={spares} />
        )}
      </Panel>
    </Row>
  );
}

/** How it is likely to fail: off the page since Bhaven's review row 46, kept whole behind `?park=reliability`. */
function Reliability({ model }: { model: MachinePageModel }) {
  return (
    <Panel
      title={model.reliability.title}
      aside={<SeeRows drill={model.reliability.drill} label={model.words.seeRows} />}
    >
      {model.reliability.fit ? (
        <Fit fit={model.reliability.fit} />
      ) : (
        <p className="v2-sub">{model.reliability.note}</p>
      )}
    </Panel>
  );
}

/** Where it has been and how complete its record is. */
function Analysis({ model }: { model: MachinePageModel }) {
  const rows = (drill?: Drill) => <SeeRows drill={drill} label={model.words.seeRows} />;
  return (
    <>
      <Panel title={model.moves.title} aside={rows(model.moves.drill)}>
        {model.moves.table ? (
          <EngineTable table={model.moves.table} />
        ) : (
          <p className="v2-sub">{model.moves.none}</p>
        )}
      </Panel>
      <Panel title={model.completeness.title}>
        <FactList facts={[model.completeness.fact]} />
      </Panel>
    </>
  );
}
