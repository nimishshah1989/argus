/* global __ENV, __VU, console */
/**
 * Mixed traffic on one plant, page by page (k6). See tools/load/README.md for how to run it and what it proves.
 *
 * Each virtual user is one person with Uptimo open all shift: they open a page (the shell's reads, then the page's own,
 * as a browser does), stay on it for 20-60 s while it polls like the real app (active emergencies every 5 s, the
 * figures version every 5 s on analytics pages, every other read every 30 s), then open the next page. A browser
 * keeps the figures it already has: the second open of a figures URL sends its ETag and gets a 304.
 *
 * `COLD` > 0 adds a storm: every `COLD_EVERY` seconds that many readers at once each open the figures for a different date
 * nothing has been worked out for (the 21 Dec 11:45 IST freeze was six of these at once). Their own wait is reported
 * as `cold_figures_ms`; the question is whether everyone else's pages stay under a second meanwhile.
 *
 * Pass mark (Nimish, 21 Dec): every page's p99 under 1 s (`page_ms{page:...}`), under 1% failed requests.
 *
 * NEVER point this at Cosmos or any real plant. It refuses a host that is not local unless ALLOW_HOST names it.
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { PAGES, ROLES, SHELL } from './pages.js';

const BASE = __ENV.BASE_URL || 'http://127.0.0.1:3000';
const HOST = __ENV.HOST || 'demo.localhost';
const PASSWORD = __ENV.PASSWORD;
const USERS = Number(__ENV.USERS || 26);
const DURATION = __ENV.DURATION || '10m';
const COLD = Number(__ENV.COLD || 0);
const COLD_EVERY = Number(__ENV.COLD_EVERY || 60);
const THINK_MIN = Number(__ENV.THINK_MIN || 20);
const THINK_MAX = Number(__ENV.THINK_MAX || 60);

const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/;
if (!LOCAL.test(BASE) && __ENV.ALLOW_HOST !== BASE.replace(/^https?:\/\//, '').split('/')[0])
  throw new Error(
    `refusing ${BASE}: not local. Set ALLOW_HOST to its host for a test server (never Cosmos).`,
  );
if (/cosmos/i.test(BASE) || /cosmos/i.test(HOST)) throw new Error('never load-test Cosmos');
if (!PASSWORD) throw new Error('PASSWORD (the load plant logins\u2019 password) is required');

const pageMs = new Trend('page_ms', true);
const coldMs = new Trend('cold_figures_ms', true);
const pollMs = new Trend('poll_ms', true);
const coldBusy = new Counter('cold_figures_busy');

const pageThresholds = Object.fromEntries(
  Object.keys(PAGES).map((page) => [`page_ms{page:${page}}`, ['p(99)<1000']]),
);

export const options = {
  scenarios: {
    people: {
      executor: 'constant-vus',
      vus: USERS,
      duration: DURATION,
      exec: 'person',
      gracefulStop: '30s',
    },
    ...(COLD > 0 && {
      // One burst every COLD_EVERY seconds: COLD cold reads fired together (http.batch), as on 21 Dec 11:45 IST.
      cold: {
        executor: 'constant-arrival-rate',
        rate: 1,
        timeUnit: `${COLD_EVERY}s`,
        preAllocatedVUs: 2,
        maxVUs: 4,
        duration: DURATION,
        startTime: '30s',
        exec: 'coldFigures',
      },
    }),
  },
  thresholds: {
    ...pageThresholds,
    page_ms: ['p(99)<1000'],
    poll_ms: ['p(99)<1000'],
    http_req_failed: ['rate<0.01'],
  },
  summaryTrendStats: ['med', 'p(90)', 'p(95)', 'p(99)', 'max', 'count'],
};

const headers = (token, extra = {}) => ({
  Host: HOST,
  Authorization: `Bearer ${token}`,
  ...extra,
});

const day = (offset) =>
  new Date(Date.now() + 330 * 60_000 + offset * 86_400_000).toISOString().slice(0, 10);

function login(username) {
  const res = http.post(
    `${BASE}/api/v1/auth/login`,
    JSON.stringify({ username, password: PASSWORD }),
    {
      headers: { Host: HOST, 'content-type': 'application/json' },
      tags: { name: 'login' },
    },
  );
  check(res, { 'login ok': (r) => r.status === 200 });
  return res.json();
}

export function setup() {
  const sessions = {};
  for (const role of Object.values(ROLES))
    for (const username of role.users) {
      const body = login(username);
      sessions[username] = { token: body.token, person: body.user.actingPersonId };
    }
  const any = sessions[ROLES.head.users[0]].token;
  const machines = http
    .get(`${BASE}/api/v1/machines`, { headers: headers(any), tags: { name: 'setup' } })
    .json()
    .items.map((m) => m.id);
  const open = http
    .get(`${BASE}/api/v1/tickets?status=open%2Cworking%2Cwaiting&limit=200`, {
      headers: headers(any),
      tags: { name: 'setup' },
    })
    .json().items;
  const closed = http
    .get(`${BASE}/api/v1/tickets?status=closed&limit=200`, {
      headers: headers(any),
      tags: { name: 'setup' },
    })
    .json().items;
  const tickets = [...open, ...closed].map((t) => ({ id: t.id, machine: t.machineId }));
  return { sessions, machines, tickets };
}

/** The VU's person: roles take their share of the VUs in order, people within a role in turn. */
function whoAmI(data) {
  const entries = Object.entries(ROLES);
  const at = ((__VU - 1) % USERS) / USERS;
  let edge = 0;
  for (const [name, role] of entries) {
    edge += role.share;
    if (at < edge || name === entries[entries.length - 1][0]) {
      const username = role.users[(__VU - 1) % role.users.length];
      return { role, roleName: name, username, ...data.sessions[username] };
    }
  }
  throw new Error('no role');
}

function pickPage(role) {
  const pages = Object.entries(role.pages);
  let roll = Math.random() * pages.reduce((sum, [, w]) => sum + w, 0);
  for (const [page, weight] of pages) if ((roll -= weight) <= 0) return page;
  return pages[0][0];
}

const pick = (items) => items[Math.floor(Math.random() * items.length)];

/** `since` as the app sends it: the window's start rounded down to the hour. */
const sinceHours = (hours) =>
  encodeURIComponent(
    new Date(Math.floor((Date.now() - hours * 3_600_000) / 3_600_000) * 3_600_000).toISOString(),
  );

function fill(url, me, data) {
  const ticket = pick(data.tickets);
  const year = Number(day(0).slice(0, 4));
  const month = day(0).slice(0, 7);
  return url
    .replaceAll('{person}', me.person)
    .replaceAll('{ticket}', ticket.id)
    .replaceAll('{machine}', url.includes('{ticket}') ? ticket.machine : pick(data.machines))
    .replaceAll('{monthAgo}', day(-30))
    .replaceAll('{since30}', sinceHours(30 * 24))
    .replaceAll('{since1}', sinceHours(24))
    .replaceAll('{monthStart}', `${month}-01`)
    .replaceAll(
      '{monthEnd}',
      new Date(Date.UTC(year, Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10),
    )
    .replaceAll('{year}', String(year))
    .replaceAll('{year1}', String(year - 1))
    .replaceAll('{year2}', String(year - 2));
}

/** One wave of reads fired together, as a browser does; returns the wave's wall time. Keeps figures ETags. */
function wave(urls, me, page, etags) {
  if (urls.length === 0) return 0;
  const started = Date.now();
  const responses = http.batch(
    urls.map((url) => {
      const extra = etags[url] ? { 'If-None-Match': etags[url] } : {};
      return [
        'GET',
        `${BASE}${url}`,
        null,
        { headers: headers(me.token, extra), tags: { page, name: url.split('?')[0] } },
      ];
    }),
  );
  responses.forEach((res, i) => {
    check(res, { 'not 5xx': (r) => r.status < 500 });
    if (__ENV.DEBUG && res.status >= 400) console.warn(`${res.status} ${page} ${urls[i]}`);
    const tag = res.headers.Etag || res.headers.ETag;
    if (tag) etags[urls[i]] = tag;
  });
  return Date.now() - started;
}

/** A list read a page of 200 at a time, one after another, to its end (TanStack's infinite query). */
function readPaged(first, me, page) {
  if (!first) return 0;
  let ms = 0;
  let cursor = null;
  do {
    const url = cursor ? `${first}&cursor=${encodeURIComponent(cursor)}` : first;
    const started = Date.now();
    const res = http.get(`${BASE}${url}`, {
      headers: headers(me.token),
      tags: { page, name: 'paged' },
    });
    ms += Date.now() - started;
    cursor = res.status === 200 ? res.json().nextCursor : null;
  } while (cursor);
  return ms;
}

/** Opening a page: the shell's reads, then the page's own, then any reads that page in turn. */
function openPage(page, me, data, etags) {
  const spec = PAGES[page];
  // A read may be asked only by some roles ({ url, only }), as the app gates it.
  const reads = spec.reads
    .filter((read) => typeof read === 'string' || read.only.includes(me.roleName))
    .map((read) => fill(typeof read === 'string' ? read : read.url, me, data));
  let ms = wave(SHELL, me, page, etags) + wave(reads, me, page, etags);
  const paged = spec.paged ? fill(spec.paged, me, data) : null;
  ms += readPaged(paged, me, page);
  pageMs.add(ms, { page });
  return { reads, paged };
}

/** Staying on the page: the 5 s polls, and every 30 s the page's other reads again. */
function stay(page, { reads, paged }, me, seconds, etags) {
  const spec = PAGES[page];
  for (let t = 5; t <= seconds; t += 5) {
    sleep(5);
    const polls = [
      [
        'GET',
        `${BASE}/api/v1/emergencies/active`,
        null,
        { headers: headers(me.token), tags: { page, name: 'poll' } },
      ],
    ];
    if (spec.figures)
      polls.push([
        'HEAD',
        `${BASE}/api/v1/analytics/figures?only=version`,
        null,
        { headers: headers(me.token), tags: { page, name: 'poll' } },
      ]);
    for (const res of http.batch(polls)) pollMs.add(res.timings.duration);
    if (t % 30 === 0) {
      // The 30 s refetch: every read but the figures (5 min), and an infinite list refetches every page it holds.
      wave(
        reads.filter((url) => !url.includes('/analytics/figures')),
        me,
        `${page} (refresh)`,
        etags,
      );
      readPaged(paged, me, `${page} (refresh)`);
    }
  }
}

// Per VU: who it is and the figures it already holds (a browser's cache), kept across its page visits.
let me = null;
const etags = {};

/** One iteration = one page visit: open it, stay on it. The first visit waits up to a minute, as people arrive. */
export function person(data) {
  if (!me) {
    me = whoAmI(data);
    sleep(Math.random() * 60);
  }
  const page = pickPage(me.role);
  const opened = openPage(page, me, data, etags);
  stay(page, opened, me, THINK_MIN + Math.floor(Math.random() * (THINK_MAX - THINK_MIN)), etags);
}

/** COLD figures reads at once, each for a day nobody has asked for: the worker works them out while the readers wait. */
export function coldFigures(data) {
  const me = data.sessions[ROLES.head.users[0]];
  const backs = new Set();
  while (backs.size < COLD) backs.add(40 + Math.floor(Math.random() * 600));
  const responses = http.batch(
    [...backs].map((back) => [
      'GET',
      `${BASE}/api/v1/analytics/figures?asOf=${day(-back)}`,
      null,
      { headers: headers(me.token), tags: { name: 'cold figures' }, timeout: '90s' },
    ]),
  );
  for (const res of responses) {
    coldMs.add(res.timings.duration);
    if (res.status === 503) coldBusy.add(1);
  }
}
