/* global __ENV, __VU */
// k6 load test for the readiness run (ADR 0240). Users sign in once in setup(); each virtual user then opens a page's reads every
// 2-8 s. Users are desk roles (a floor login is refused most analytics reads, which would make a third of the load cheap
// 403s). A burst scenario fires the slow analytics reads all at once at the start, as on 21 Dec when six cold
// figures reads froze the API. Env: BASE, HOSTHDR (tenant host), PW, USERS (comma list), VUS (default 30).
import http from 'k6/http';
import { check, sleep } from 'k6';
const BASE = __ENV.BASE,
  HOST = __ENV.HOSTHDR,
  PW = __ENV.PW;
const USERS = (__ENV.USERS || 'tarak').split(',');
const VUS = Number(__ENV.VUS || 30);
const month = new Date().toISOString().slice(0, 7);
export const options = {
  scenarios: {
    burst: { executor: 'per-vu-iterations', vus: 6, iterations: 1, exec: 'burst' },
    people: {
      executor: 'ramping-vus',
      startTime: '5s',
      startVUs: 0,
      exec: 'people',
      stages: [
        { duration: '30s', target: VUS },
        { duration: '3m', target: VUS },
        { duration: '15s', target: 0 },
      ],
    },
  },
  // 403 is a role saying no (a technician opening analytics), not a failure.
  thresholds: { http_req_duration: ['p(99)<1000'], 'checks{check:not 5xx}': ['rate==1'] },
  summaryTrendStats: ['med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};
const PAGES = {
  today: [
    '/api/v1/auth/me',
    '/api/v1/config',
    '/api/v1/state',
    '/api/v1/board/today',
    '/api/v1/emergencies/active',
    '/api/v1/analytics/action-center',
  ],
  analytics: [
    '/api/v1/analytics/figures',
    '/api/v1/analytics/insights',
    '/api/v1/emergencies/active',
  ],
  breakdowns: ['/api/v1/tickets', '/api/v1/machines', '/api/v1/emergencies/active'],
  pm: [
    `/api/v1/pm/calendar?from=${month}-01&to=${month}-28`,
    '/api/v1/pm/occurrences',
    '/api/v1/emergencies/active',
  ],
  spares: ['/api/v1/spares', '/api/v1/spares/critical'],
  desk: [
    '/api/v1/state/crew',
    '/api/v1/tickets/recent-codes',
    '/api/v1/my/actions',
    '/api/v1/conversation/threads',
  ],
  search: ['/api/v1/analytics/fix-search?q=spindle', '/api/v1/search?q=pump'],
};
// Sign each user in once, before the test: one login per VU trips the login rate limit (429), which is the limit
// working, not a load result.
export function setup() {
  const h = {
    headers: { Host: HOST, 'content-type': 'application/json' },
    tags: { name: 'login' },
  };
  return USERS.map((u) => {
    const r = http.post(
      `${BASE}/api/v1/auth/login`,
      JSON.stringify({ username: u, password: PW, device: 'k6' }),
      h,
    );
    check(r, { 'login ok': (x) => x.status === 200 });
    return r.json('token');
  });
}
const tokenFor = (tokens) => tokens[(__VU - 1) % tokens.length];
export function burst(tokens) {
  const t = tokenFor(tokens);
  const auth = {
    headers: { Host: HOST, Authorization: `Bearer ${t}` },
    tags: { scenario: 'burst' },
  };
  const res = http.batch(
    [
      '/api/v1/analytics/figures',
      '/api/v1/analytics/insights',
      '/api/v1/analytics/action-center',
    ].map((p) => ['GET', `${BASE}${p}`, null, { ...auth, tags: { name: p, scenario: 'burst' } }]),
  );
  res.forEach((r) => check(r, { 'burst not 5xx': (x) => x.status < 500 }));
}
export function people(tokens) {
  const token = tokenFor(tokens);
  const names = Object.keys(PAGES);
  const page = names[Math.floor(Math.random() * names.length)];
  const reqs = PAGES[page].map((p) => [
    'GET',
    `${BASE}${p}`,
    null,
    {
      headers: { Host: HOST, Authorization: `Bearer ${token}` },
      tags: { name: p.split('?')[0], page },
    },
  ]);
  const res = http.batch(reqs);
  res.forEach((r) => check(r, { 'not 5xx': (x) => x.status < 500 }, { check: 'not 5xx' }));
  sleep(2 + Math.random() * 6);
}
