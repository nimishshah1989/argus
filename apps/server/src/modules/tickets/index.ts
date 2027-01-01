import { defineModule, setMachineSwitchOffCheck } from '../../kernel/index.js';
import { activeTicketId } from './repo/list.js';
import { registerTickets } from './routes.js';

export { figuresFromRow } from './mapper.js';
export { figureDrift, type DriftLine } from './drift.js';
export {
  rereadFloorText,
  rereadLines,
  type RereadField,
  type RereadResult,
  type RereadTerm,
} from './reread.js';
export { faultRereadLines, rereadFaultCodes, type FaultRereadResult } from './fault-reread.js';
export { purgeIdempotencyKeys } from './repo/idempotency.js';
export { ticketStory, type StoryPerson, type TicketStory } from './story.js';
export { loadEvents, lockRefCounter, reviveCorrection } from './repo/ticket.js';
export { loadReport, type StoredReport } from './repo/report.js';
export { pmJobPeople } from './repo/pm-signoff.js';
export {
  raisePlannedTicket,
  PlannedRaiseError,
  type PlannedTicketInput,
  type PlannedTicketResult,
} from './planned.js';
export {
  runPmGenerate,
  type PmGenerateOptions,
  type PmGenerateResult,
  type PmScheduledElsewhere,
} from './pm-generate.js';
export {
  lockPmSchedule,
  openPmTicketIds,
  pmReportsForExport,
  pmTicketFacts,
  pmTicketsForCalendar,
  pmTicketsClosedBetween,
  type ClosedPmTicketRow,
  type PmCalendarTicketRow,
  type PmExportReportRow,
  type PmTicketFacts,
} from './repo/pm.js';
export {
  breakdownsReportedBetween,
  openBreakdownsOfMachine,
  type BreakdownFacts,
  type OpenBreakdownFacts,
} from './repo/breakdown-facts.js';
export { pmSignoffsOf, pmTicketsAwaitingSignature, redatePmSignoffs } from './repo/pm-signoff.js';
export { pmSignable } from './pm-signoff.js';
export { startPmJobs, type PmJobDeps } from './pm-jobs.js';
export { runTasksRaise, startPlantTaskJobs, TASKS_RAISE_QUEUE } from './plant-task-jobs.js';
export { setTaskLeave, type TaskLeavePort } from './plant-task-ports.js';
export { cancelOldPmJobs, type PmJobCleanupLine } from './cleanup.js';
export { setPmCalendar, setPmJobPlan, setPmPlannedPeople, type PmCalendarPort } from './ports.js';
export { activeTicketRefsOfPerson } from './repo/people.js';
export { ticketAlertFacts, type AlertFacts } from './repo/alerts.js';
export {
  appendEscalationEvent,
  escalationStepDone,
  ticketDownFacts,
  type DownFacts,
} from './repo/escalation.js';
export { oemCauseEventRows, plantEventLines, whyWhyEventRows } from './repo/events.js';
export {
  eventsForInsights,
  reportsForInsights,
  reportCodesByTicketIds,
  ticketFactsByIds,
  ticketsForInsights,
} from './repo/insights.js';
export {
  eventsForWorkFlow,
  liveBreakdownMonths,
  responseRepairRows,
  stretchesForWorkFlow,
  ticketsForWorkFlow,
} from './repo/workflow.js';
export { loadSeverityMatrix, refreshMachineSeverity } from './severity.js';
export {
  loadWhyWhy,
  saveWhyWhy,
  whyWhyState,
  WHY_WHY_READ_REFUSAL,
  WHY_WHY_WRITE_REFUSAL,
} from './why-why.js';
export { ladderEventRows, type LadderEventRow } from './repo/ladder.js';
export {
  lockTicket,
  slaCandidateIds,
  slaActiveIds,
  slaTicketRows,
  ticketAckFacts,
  ticketEventRows,
  type SlaTicketRow,
} from './repo/sla.js';

export const ticketsModule = defineModule({
  name: 'tickets',
  register: (app, config) => {
    // A machine with a breakdown or support ticket still open cannot be switched off: its tile would leave the board.
    setMachineSwitchOffCheck(async (client, tenantId, machineId) =>
      (await activeTicketId(client, tenantId, machineId))
        ? 'This machine has an open ticket; close or cancel it first'
        : null,
    );
    registerTickets(app, config);
  },
});
export {
  closedAwaitingSignoff,
  signoffOutcomeTickets,
  type AwaitingSignoffRow,
  type SignoffCursor,
} from './repo/signoff.js';
export {
  dayJobRows,
  machineHistory,
  notesSeenElsewhere,
  pdfTicketRow,
  pendingRows,
  peopleWhoWorked,
  type HistoryRow,
  type StateAtEnd,
} from './repo/history.js';
export {
  importedChildren,
  importedTicketRows,
  insertImportedCrew,
  insertImportedEvent,
  insertImportedReport,
  insertImportedSegment,
  insertImportedTicket,
  insertReportPerson,
  raiseRefCounter,
  removeImported,
  refCounterRows,
  refsByIds,
  setParent,
  ticketParents,
  ticketRefsLike,
  ticketStatusByRef,
} from './repo/imported.js';
export { machineTicketCounts, searchTickets, type TicketSearchRow } from './repo/search.js';
export { pmResultsBetween, type PmResultRow } from './repo/pm-results.js';
export { ticketChatHeads, type TicketChatHead } from './repo/chat-heads.js';
export { countTickets, initRefCounters } from './repo/seed.js';
export { importTickets, type ImportedTicketRow } from './import.js';
export {
  raisedTicketsFor,
  reportsForEngine,
  ticketsForEngine,
  type RaisedTicket,
} from './repo/analytics.js';
