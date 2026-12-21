/**
 * What each page asks the API for when it opens, recorded from a production build in a real browser (Playwright,
 * 21 Dec 2026, Desk, machine and Floor mine pages re-recorded on 4bf68ed2, a head, a technician, an operator and a plant head on the invented Cosmos-sized plant). Every page
 * first loads the shell (`SHELL`); the page's own reads follow. `{person}`, `{machine}`, `{ticket}` and `{monthAgo}`
 * are filled in per user at run time.
 *
 * `figures: true` marks an analytics page: while it stays open it asks every 5 s whether the figures moved
 * (HEAD ?only=version). Every page re-reads its other queries every 30 s (the app's TanStack default) and the active
 * emergencies every 5 s (the SOS watch, on every screen).
 *
 * Re-record when a page's reads change: run the stack and `tools/load/README.md` step 4.
 */

export const SHELL = ['/api/v1/config', '/api/v1/auth/me', '/api/v1/emergencies/active'];

const MINE = '/api/v1/tickets?personId={person}&status=working%2Cwaiting&limit=200';
// Since PR 1100 a page reads the figures in parts: meta (names, dates) and light (the small figures most screens show);
// a heavy part (breakdown log, checklist) only on the page that shows it.
const META = '/api/v1/analytics/figures?part=meta';
const LIGHT = '/api/v1/analytics/figures?part=light';

export const PAGES = {
  '/desk': { reads: ['/api/v1/state', '/api/v1/brand', MINE, '/api/v1/board/signoff'] },
  '/desk/mine': {
    reads: [
      '/api/v1/state',
      '/api/v1/my/actions',
      '/api/v1/tickets?status=working%2Cwaiting%2Cclosed&since={since30}&limit=200',
      MINE,
      '/api/v1/tickets?personId={person}&status=working%2Cwaiting%2Cclosed&since={since30}&limit=200',
    ],
  },
  // The team view reads the last 30 days' closed tickets, a page of 200 at a time, one after another (PR 1075).
  '/desk/team': {
    reads: [
      '/api/v1/state',
      '/api/v1/state/crew',
      '/api/v1/tickets?status=cancelled&since={since1}&limit=200',
      MINE,
    ],
    paged: '/api/v1/tickets?status=closed&since={since30}&limit=200',
  },
  '/desk/board': { reads: ['/api/v1/state', '/api/v1/board/today', MINE] },
  '/desk/ticket': {
    reads: [
      '/api/v1/tickets/{ticket}',
      '/api/v1/tickets?machineId={machine}&status=closed&kind=stopped%2Csupport&limit=20',
      '/api/v1/tickets/{ticket}/photos',
      '/api/v1/tickets/{ticket}/diagnosis',
    ],
  },
  '/analytics/today': {
    figures: true,
    reads: [
      META,
      LIGHT,
      '/api/v1/analytics/response-repair',
      '/api/v1/pm/occurrences',
      '/api/v1/analytics/figures?part=light&asOf={monthAgo}',
      '/api/v1/state',
      '/api/v1/analytics/action-center',
    ],
  },
  '/analytics/today/action-center': {
    figures: true,
    reads: [
      '/api/v1/analytics/action-center',
      '/api/v1/analytics/insights',
      LIGHT,
      '/api/v1/analytics/figures?part=light&asOf={monthAgo}',
      '/api/v1/state',
    ],
  },
  '/analytics/today/checklist': {
    figures: true,
    reads: [
      META,
      LIGHT,
      '/api/v1/analytics/figures?part=data-checklist',
      '/api/v1/analytics/figures?part=a10-problems',
      '/api/v1/analytics/insights',
    ],
  },
  '/analytics/today/dashboards': {
    figures: true,
    reads: [
      META,
      LIGHT,
      '/api/v1/analytics/figures?part=data-checklist',
      '/api/v1/dashboards',
      '/api/v1/analytics/insights',
      '/api/v1/board/today',
    ],
  },
  '/analytics/breakdowns': {
    figures: true,
    reads: [META, '/api/v1/analytics/figures?part=breakdown-log'],
  },
  '/analytics/cost': { figures: true, reads: [META, LIGHT] },
  '/analytics/reports': { figures: true, reads: [META, LIGHT] },
  '/analytics/machines': {
    figures: true,
    reads: [META, LIGHT, '/api/v1/analytics/figures?part=light&asOf={monthAgo}'],
  },
  '/analytics/machine': {
    figures: true,
    reads: [
      META,
      LIGHT,
      '/api/v1/tickets?machineId={machine}&status=open%2Cworking%2Cwaiting&limit=200',
      '/api/v1/tickets?machineId={machine}&limit=200',
      '/api/v1/pm/occurrences?machineId={machine}',
      // Asked only by a login allowed to read the registers (PR 1076): here, the head.
      { url: '/api/v1/settings/registers', only: ['head'] },
    ],
  },
  '/analytics/pm': {
    figures: true,
    reads: [META, LIGHT, '/api/v1/pm/calendar?from={monthStart}&to={monthEnd}'],
  },
  '/analytics/pm-dates': { reads: ['/api/v1/pm/occurrences'] },
  '/analytics/planner': { reads: ['/api/v1/planner/board'] },
  '/analytics/work-flow': { reads: ['/api/v1/analytics/work-flow'] },
  '/analytics/emergencies': { reads: ['/api/v1/emergencies'] },
  '/chat': {
    reads: [
      '/api/v1/conversation/threads',
      '/api/v1/conversation/people',
      '/api/v1/conversation/online',
    ],
  },
  '/spares': {
    reads: ['/api/v1/spares', '/api/v1/spares/queue', '/api/v1/spares/consumption'],
  },
  '/floor': { reads: ['/api/v1/state', '/api/v1/speech'] },
  '/floor/mine': { reads: ['/api/v1/state', '/api/v1/tickets?raisedBy={person}'] },
  '/floor/chat': { reads: ['/api/v1/conversation/threads', '/api/v1/conversation/people'] },
};

/**
 * Who opens what, and how often (weights). The head and supervisor live on the Desk and Today; technicians and
 * operators on the Floor; the plant head on the analytics pages. An assumption, not a measurement: Cosmos logs do
 * not say which page a request came from.
 */
export const ROLES = {
  head: {
    users: ['tarak'],
    share: 0.15,
    pages: {
      '/desk': 6,
      '/desk/mine': 2,
      '/desk/team': 1,
      '/desk/board': 1,
      '/desk/ticket': 5,
      '/analytics/today': 4,
      '/analytics/today/action-center': 2,
      '/analytics/today/checklist': 1,
      '/analytics/today/dashboards': 1,
      '/analytics/breakdowns': 2,
      '/analytics/cost': 1,
      '/analytics/reports': 1,
      '/analytics/machines': 2,
      '/analytics/machine': 3,
      '/analytics/pm': 1,
      '/analytics/pm-dates': 1,
      '/analytics/planner': 1,
      '/analytics/work-flow': 1,
      '/analytics/emergencies': 1,
      '/chat': 2,
      '/spares': 1,
    },
  },
  // A supervisor's figures carry no money, so no Cost page; otherwise a head's mix.
  supervisor: {
    users: ['navya'],
    share: 0.1,
    pages: {
      '/desk': 6,
      '/desk/mine': 2,
      '/desk/team': 1,
      '/desk/board': 1,
      '/desk/ticket': 5,
      '/analytics/today': 4,
      '/analytics/breakdowns': 2,
      '/analytics/machines': 2,
      '/analytics/machine': 3,
      '/analytics/pm': 1,
      '/chat': 2,
    },
  },
  technician: {
    users: ['ojas', 'zubin', 'ivaan', 'kairav', 'lakshit', 'reyansh', 'shaurya'],
    share: 0.45,
    pages: { '/floor': 6, '/floor/mine': 4, '/floor/chat': 2 },
  },
  operator: {
    users: ['aarush', 'darsh', 'eshan', 'hridaan', 'kiaan', 'nirvaan', 'vihaan'],
    share: 0.2,
    pages: { '/floor': 6, '/floor/mine': 2 },
  },
  plant_head: {
    users: ['saanvi'],
    share: 0.1,
    pages: {
      '/analytics/today': 4,
      '/analytics/today/dashboards': 2,
      '/analytics/breakdowns': 2,
      '/analytics/cost': 2,
      '/analytics/reports': 1,
      '/analytics/machines': 2,
      '/analytics/machine': 1,
    },
  },
};
