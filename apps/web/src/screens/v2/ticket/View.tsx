import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { CommandAction, CommandBody, Config, Me, TicketDetail } from '../../../api.js';
import { actorFrom, crewFrom } from '../../../components/actionSpecs.js';
import { peopleNames } from '../../../components/format.js';
import { holds } from '../../../data/index.js';
import { readsAnalytics } from '../../../roles.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Panel } from '../../../ui/v2/panel.js';
import { fixPageHref } from '../desk/fix-model.js';
import { editPath } from '../breakdown-edit/api.js';
import { TicketPhotos } from '../ticket-photos/Photos.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import { ReportControls } from './actions/ReportControls.js';
import { LockoutGate } from './LockoutGate.js';
import { hasReportContext, lockoutFor, type TicketModel } from './model.js';
import { AdminCard } from './parts/AdminCard.js';
import { DiagnosisCard, seesDiagnosis } from './parts/DiagnosisCard.js';
import { DownloadPdfButton } from './parts/DownloadPdf.js';
import { Facts } from './parts/Facts.js';
import { LockoutCard } from './parts/LockoutCard.js';
import { LastTimeCard } from './parts/LastTimeCard.js';
import { TicketManualCard } from '../manual/TicketManualCard.js';
import { wantsLastTime } from './last-time.js';
import { PmReportCard } from './parts/PmReportCard.js';
import { PmRequestsCard } from './parts/PmRequests.js';
import { PmPdfButton, PmSignoffCard } from './parts/PmSignoff.js';
import { PILL_TONE, LockoutTag, StatusTag } from './parts/StatusTag.js';
import { SignoffCard, signoffWaiting } from './parts/SignoffCard.js';
import { TaskCard } from './parts/TaskCard.js';
import { SlaTimers } from './SlaTimers.js';
import { mayIssueSpares, SparesPicker } from '../spares/Picker.js';
import './elevate-ticket.css';
import { WorkChat } from '../chat/WorkChat.js';
import { PlantTaskCard } from '../plant-tasks/TaskCards.js';
import { TASK_CHANNEL } from '@uptimo/shared';

const TICKET_CHAT = 'ticket' as const;
/** Whoever works tickets adds photos to one (row 83). */
const addsPhotos = (me: Me | undefined | null): boolean => holds(me?.role, 'tickets.work');
/** A plant task's own person adds its photo too; the server checks the task is theirs (ADR 0450). */
const addsPhotosTo = (ticket: TicketDetail['ticket'], me: Me | undefined | null): boolean =>
  addsPhotos(me) ||
  (ticket.raisedChannel === 'task' &&
    !!me?.actingPersonId &&
    ticket.assignedToPersonId === me.actingPersonId);

export type TicketViewProps = {
  model: TicketModel;
  /** The reply, config and login the action parts take (tasks, sign-off, clocks, lockout, PM report, admin, actions). */
  detail: TicketDetail;
  config?: Config;
  me?: Me;
  run: (ticketId: string, action: CommandAction, body: CommandBody) => Promise<boolean>;
  pending: boolean;
  error: string | null;
  /** Opens the full-screen close flow: Write report and close ('close') or Fill report ('late'). */
  onFlow: (mode: 'close' | 'late') => void;
};

/**
 * The head, in Bhaven's order (review row 54): the problem first, its note (the line that sums the minutes up), then
 * the status chips, the machine line and who acknowledged. A `header` element: the e2e specs read the status words
 * inside the last header on the page. The title and ref sit in the Shell's header, not here.
 */
function Head({ model, lockout, task }: { model: TicketModel; lockout: boolean; task: boolean }) {
  const { t } = useTranslation();
  const lede = task ? undefined : model.takeaways['ticket.minutes'];
  const label = task ? t('ptask.field.title') : t('bdReview.problemLabel');
  return (
    <header className="v2-stack v2-ticket-gap-sm">
      {/* Bhaven's review row 53 (22 Dec): the problem stands apart from the Note under it, labelled and boxed. */}
      <section className="elw-problem" aria-label={label}>
        <p className="elw-problem-label">{label}</p>
        <p className="v2-lede elw-problem-text">{model.problem}</p>
      </section>
      {lede ? <Takeaway data={lede} /> : null}
      <div className="v2-ticket-chips">
        {model.stage ? <KeyPill {...model.stage} /> : null}
        {model.chips.map((chip) => (
          <StatusTag key={`${chip.group}.${chip.id}`} status={chip} />
        ))}
        {lockout ? <LockoutTag /> : null}
      </div>
      {model.machineLine ? <p className="v2-sub">{model.machineLine}</p> : null}
      {model.acknowledgedBy ? <p className="v2-sub">{model.acknowledgedBy}</p> : null}
    </header>
  );
}

/** The report form and the action bar, then Share on WhatsApp and Download PDF (outside the Actions region). */
/** Bhaven's review row 86: a breakdown on a machine offers its past fixes to anyone who works tickets or reads the figures. */
const findsFix = (ticket: TicketDetail['ticket'], me: Me | undefined | null): boolean =>
  ticket.kind !== 'general' &&
  Boolean(ticket.machineId) &&
  ['open', 'working', 'waiting'].includes(ticket.status) &&
  (holds(me?.role, 'tickets.work') || readsAnalytics(me?.role ?? ''));

/** Bhaven's review row 56: the admin edits a breakdown's report in the old form (a PM job's report is not one). */
const editsReport = (detail: TicketDetail, me: Me | undefined | null): boolean =>
  Boolean(detail.report && !detail.report.pmReport) && holds(me?.role, 'tickets.correct');

function Actions(props: TicketViewProps) {
  const { t } = useTranslation();
  const { model, detail, config, me, run, pending, error, onFlow } = props;
  const { ticket, people } = detail;
  const actor = me ? actorFrom(me) : null;
  return (
    <div className="v2-stack v2-ticket-gap-sm">
      {hasReportContext(config, me) && actor !== null ? (
        <ReportControls
          ticket={ticket}
          config={config!}
          personId={me!.actingPersonId!}
          actor={actor}
          crew={crewFrom(people)}
          command={(action, body) => run(ticket.id, action, body)}
          pending={pending}
          error={error}
          events={detail.events}
          onFlow={onFlow}
        />
      ) : null}
      <div className="v2-ticket-buttons">
        <a
          href={model.share.href}
          target="_blank"
          rel="noopener noreferrer"
          className="v2-btn v2-btn-ghost"
        >
          {model.share.label}
        </a>
        {detail.report?.pmReport ? (
          <PmPdfButton ticket={ticket} />
        ) : detail.report ? (
          <DownloadPdfButton ticket={ticket} />
        ) : null}
        {editsReport(detail, me) ? (
          <Link className="v2-btn v2-btn-ghost" to={editPath(ticket.id)}>
            {t('bdReview.edit.open')}
          </Link>
        ) : null}
        {findsFix(ticket, me) ? (
          <Link
            className="v2-btn v2-btn-ghost"
            to={fixPageHref({ machineId: ticket.machineId, q: ticket.problem })}
          >
            {t('fixFind.open')}
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/** Downtime, hands-on and waiting: each value alone in its `dd`, the hint and yardstick outside it. */
function Minutes({ model, hidden = false }: { model: TicketModel; hidden?: boolean }) {
  const { minutes } = model;
  if (!minutes || hidden) return null;
  return (
    <Panel title={minutes.heading}>
      <dl className="v2-facts elw-minutes">
        {minutes.figures.map((figure) => (
          <div key={figure.id}>
            <dt className="v2-sub">{figure.label}</dt>
            <dd className="v2-fact-value v2-num">{figure.value}</dd>
            {figure.hint ? <span className="v2-sub">{figure.hint}</span> : null}
            <span className="v2-yardstick">{figure.yardstick}</span>
          </div>
        ))}
      </dl>
      {minutes.split ? <Split split={minutes.split} /> : null}
    </Panel>
  );
}

/** Where the time since reported went, as one stacked bar with its key (ADR 0147); the bar is decoration beside the words. */
function Split({ split }: { split: NonNullable<NonNullable<TicketModel['minutes']>['split']> }) {
  const total = split.parts.reduce((sum, p) => sum + p.minutes, 0) || 1;
  return (
    <div className="elw-split">
      <p className="v2-sub">{split.label}</p>
      <div className="elw-split-bar" aria-hidden="true">
        {split.parts.map((p) =>
          p.minutes > 0 ? (
            <span
              key={p.id}
              data-part={p.id}
              style={{ width: `${((p.minutes / total) * 100).toFixed(1)}%` }}
            />
          ) : null,
        )}
      </div>
      <ul className="elw-split-key">
        {split.parts.map((p) => (
          <li key={p.id} data-part={p.id}>
            {p.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Lead first, then the crew: role, joined, minutes and left; the person with the most time is marked. */
function People({ model }: { model: TicketModel }) {
  const { t } = useTranslation();
  const { people } = model;
  const takeaway = model.takeaways['ticket.people'];
  return (
    <Panel title={people.heading}>
      {takeaway ? <Takeaway data={takeaway} /> : null}
      {people.rows.length === 0 ? (
        <p className="v2-sub">{people.empty}</p>
      ) : (
        <div className="v2-ticket-scroll">
          <table className="v2-table">
            <thead>
              <tr>
                <th scope="col">{t('detail.col.person')}</th>
                <th scope="col">{t('detail.col.role')}</th>
                <th scope="col">{t('detail.col.joined')}</th>
                <th scope="col" className="v2-num-head">
                  {t('detail.col.minutes')}
                </th>
                <th scope="col">{t('detail.col.left')}</th>
              </tr>
            </thead>
            <tbody>
              {people.rows.map((row) => (
                <tr key={row.key} data-worst={row.key === takeaway?.outlier || undefined}>
                  <td>{row.name}</td>
                  <td>{row.role}</td>
                  <td className="v2-num">{row.joined ?? '—'}</td>
                  <td className="v2-num-cell">{row.value}</td>
                  <td className="v2-num">{row.left ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/** Every event oldest first, a dot in its tone; "Set the ladder" under an escalation nobody was told about. */
function History({ model }: { model: TicketModel }) {
  const { history } = model;
  return (
    <Panel title={history.heading}>
      {history.rows.length === 0 ? (
        <p className="v2-sub">{history.empty}</p>
      ) : (
        <ol className="v2-ticket-history">
          {history.rows.map((row) => (
            <li key={row.key} data-tone={PILL_TONE[row.tone]}>
              <span className="v2-h3">{row.title}</span>
              <span className="v2-sub">
                <time dateTime={row.at}>{row.when}</time>
                {row.detail ? ` · ${row.detail}` : null}
              </span>
              {row.link ? (
                <Link to={row.link.to} className="v2-btn v2-btn-ghost">
                  {row.link.label}
                </Link>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

/** Production's requests on a PM job before its report is filed; afterwards they stand under the report. */
function OpenPmRequests({ detail, config }: Pick<TicketViewProps, 'detail' | 'config'>) {
  if (detail.ticket.raisedChannel !== 'pm' || detail.report) return null;
  return <PmRequestsCard of={{ ticketId: detail.ticket.id }} timeZone={config?.timeZone} />;
}

/** The breakdown report's rows, or the PM job's report. */
function Report({
  model,
  detail,
  names,
  config,
}: Pick<TicketViewProps, 'model' | 'detail' | 'config'> & {
  names: Record<string, string>;
}) {
  if (model.report)
    return (
      <Panel title={model.report.heading}>
        <Facts rows={model.report.rows} />
      </Panel>
    );
  const pm = detail.report?.pmReport;
  if (!pm) return null;
  return (
    <>
      <PmReportCard report={pm} names={names} checklist={detail.pmPlan?.checklist ?? []} />
      <PmRequestsCard of={{ ticketId: detail.ticket.id }} timeZone={config?.timeZone} />
      {detail.pmSignable ? (
        <PmSignoffCard
          ticketId={detail.ticket.id}
          signoffs={pm.signoffs}
          signable={detail.pmSignable}
          timeZone={config?.timeZone}
        />
      ) : null}
    </>
  );
}

/**
 * S29 Ticket body on the v2 kit, in Bhaven's order (review row 54): the problem, its note and status, the actions,
 * "Last time on this machine", then the facts, the minutes, the breakdown report, the full history, the spares used and
 * who worked on it; then the lockout, likely causes, chat, sign-off, follow-up task and admin. One column, phone and
 * wide alike, so the order reads the same. While production's OK is awaited, the sign-off card goes first. The SLA
 * timers are parked (row 55): they show only on `?sla=1`, as they were.
 */
export function TicketView(props: TicketViewProps): ReactNode {
  const { t } = useTranslation();
  const { model, detail, config, me } = props;
  const { ticket } = detail;
  const names = peopleNames(config?.people);
  const signoffFirst = signoffWaiting(ticket);
  const [params] = useSearchParams();
  const task = ticket.raisedChannel === TASK_CHANNEL;
  return (
    <LockoutGate key={ticket.id} ticketId={ticket.id} {...lockoutFor(detail, me)}>
      <div className="v2-stack v2-ticket">
        {signoffFirst ? <SignoffCard ticket={ticket} config={config} /> : null}
        <Head model={model} lockout={Boolean(ticket.lockout)} task={task} />
        <Actions {...props} />
        <PlantTaskCard ticket={ticket} config={config} me={me} />
        <OpenPmRequests detail={detail} config={config} />
        {wantsLastTime(ticket) ? <LastTimeCard ticket={ticket} config={config} /> : null}
        <TicketManualCard ticket={ticket} me={me} />
        {params.get('sla') === '1' ? <SlaTimers ticket={ticket} detailed config={config} /> : null}
        <Panel title={t('ticket.facts')}>
          <Facts rows={model.facts} />
        </Panel>
        <Minutes model={model} hidden={task} />
        <Report model={model} detail={detail} names={names} config={config} />
        <TicketPhotos ticketId={ticket.id} canAdd={addsPhotosTo(ticket, me)} />
        <History model={model} />
        {detail.report && !detail.report.pmReport && mayIssueSpares(me) ? (
          <SparesPicker ticketId={ticket.id} />
        ) : null}
        <People model={model} />
        <LockoutCard names={names} timeZone={config?.timeZone} />
        {ticket.kind === 'stopped' && seesDiagnosis(me) ? (
          <DiagnosisCard ticketId={ticket.id} />
        ) : null}
        <WorkChat kind={TICKET_CHAT} workId={ticket.id} />
        {signoffFirst ? null : <SignoffCard ticket={ticket} config={config} />}
        <TaskCard detail={detail} config={config} />
        <AdminCard ticket={ticket} config={config} me={me} />
      </div>
    </LockoutGate>
  );
}
