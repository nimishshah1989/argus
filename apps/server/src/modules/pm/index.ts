import { contributeTicketListener, defineModule } from '../../kernel/index.js';
import { registerPmRoutes } from './routes.js';
import { settleOnTicketWrite } from './ticket-listener.js';

export {
  PM_ADVANCE_QUEUE,
  runPmAdvance,
  type PmAdvanceOptions,
  type PmAdvanceResult,
} from './advance.js';
export { PM_ADVANCE_CRON, startPmAdvanceJobs, type PmAdvanceJobDeps } from './jobs.js';
export { setRosterAvailability } from './ports.js';
export { pmCalendarFor } from './calendar.js';
export { plannedPeopleOfTicket, pmBlocks } from './repo/assignments.js';
export { pmThreadFacts, type PmThreadFacts } from './thread-facts.js';
export { requestsOfTicket } from './requests.js';
export { machinesWithOpenOccurrence, pmDatesForEngine } from './repo/occurrences.js';
export { plannedOnOfTicket, planOfTicket } from './repo/job-date.js';

/**
 * The PM workflow (ADR 0095): a planned PM date walks from proposed to done with production's agreement. The module
 * hears of a PM job's close or cancel through the kernel's ticket listener, in the ticket's own transaction, because
 * the tickets module may not call this one.
 */
export const pmModule = defineModule({
  name: 'pm',
  register: (app, config) => {
    contributeTicketListener('pm-occurrence', settleOnTicketWrite);
    registerPmRoutes(app, config);
  },
});
