// @vitest-environment node
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import type { DiagnosisReply } from '../../../api.js';
import { openBreakdown } from '../machine/blocks.js';
import { DiagnosisPanel, seesDiagnosis } from './parts/DiagnosisCard.js';
import { TICKET } from './fixture.js';

/** The read-only "Likely causes" card (wireframe S29, slice 72c). */
const draw = (reply: DiagnosisReply, forRef?: { ticketId: string; ref: string }) =>
  renderToStaticMarkup(h(MemoryRouter, null, h(DiagnosisPanel, { reply, forRef })));

const EVIDENCE = '11111111-1111-4111-8111-111111111111';
const ready = (over: Partial<NonNullable<DiagnosisReply['diagnosis']>> = {}): DiagnosisReply => ({
  state: 'ready',
  diagnosis: {
    createdAt: '2026-12-13T10:00:00.000Z',
    sample: false,
    safetyFlagged: true,
    safetyReason: '[P2] noted a leak at [PLANT]; call [PHONE]',
    safetyWords: ['leak', 'oil'],
    coverage: {
      thisMachine: 12,
      withNotes: 7,
      sameModel: 9,
      sameModelMachines: 3,
      templatesLeftOut: 0,
    },
    candidates: [
      {
        cause: 'Worn spindle bearing, last changed by [P1]',
        firstCheck: 'Listen at the bearing housing',
        expectedFix: 'Replace the bearing',
        isGuess: false,
        evidence: [{ ticketId: EVIDENCE, ref: 'BD-2291' }],
      },
      {
        cause: 'Loose belt',
        firstCheck: 'Check tension',
        expectedFix: 'Tighten',
        isGuess: true,
        evidence: [],
      },
    ],
    ...over,
  },
});

describe('Likely causes card', () => {
  it('draws nothing when no diagnosis exists', () => {
    expect(draw({ state: 'none', diagnosis: null })).toBe('');
  });

  it('says when it is working and when it failed', () => {
    expect(draw({ state: 'pending', diagnosis: null })).toContain('Working out likely causes');
    expect(draw({ state: 'failed', diagnosis: null })).toContain('No suggestion this time.');
  });

  it('opens with the lockout line, then the safety box, then causes with their evidence', () => {
    const html = draw(ready());
    const lockout = html.indexOf('Lockout first');
    const safety = html.indexOf('Safety first:');
    const cause = html.indexOf('Worn spindle bearing');
    expect(lockout).toBeGreaterThan(-1);
    expect(safety).toBeGreaterThan(lockout);
    expect(cause).toBeGreaterThan(safety);
    expect(html).toContain('Notes mention: leak, oil');
    expect(html).toContain(`href="/desk/${EVIDENCE}"`);
    expect(html).toContain('A guess: no past ticket supports it.');
    expect(html).toContain('Suggested by AI from past tickets. A person decides.');
    expect(html).toContain('Based on 12 past tickets on this machine (7 with useful notes)');
  });

  it('never prints a placeholder or a name: people read "a colleague"', () => {
    const html = draw(ready());
    expect(html).not.toMatch(/\[P\d+\]|\[PLANT\]|\[PHONE\]/);
    expect(html).toContain('last changed by a colleague');
    expect(html).toContain('a colleague noted a leak at the plant; call a phone number');
  });

  it('labels a test-provider answer as a sample and leaves out the safety box when not flagged', () => {
    const html = draw(ready({ sample: true, safetyFlagged: false }));
    expect(html).toContain('Sample answer: no AI key is set');
    expect(html).not.toContain('Safety first:');
  });

  it('names and links the open breakdown on the Machine page', () => {
    const html = draw(ready(), { ticketId: 'abc', ref: 'BD-9001' });
    expect(html).toContain('For BD-9001');
    expect(html).toContain('href="/desk/abc"');
  });

  it('is for supervisors, heads, the plant head and admin only', () => {
    const roles = ['operator', 'technician', 'supervisor', 'head', 'plant_head', 'admin', 'board'];
    expect(roles.filter((role) => seesDiagnosis({ role } as never))).toEqual([
      'supervisor',
      'head',
      'plant_head',
      'admin',
    ]);
    expect(seesDiagnosis(undefined)).toBe(false);
  });
});

describe('openBreakdown (Machine page)', () => {
  it('picks the newest open breakdown and ignores tasks and closed tickets', () => {
    const t = (id: string, kind: string, status: string, reportedAt: string) =>
      ({ ...TICKET, id, ref: id.toUpperCase(), kind, status, reportedAt }) as typeof TICKET;
    expect(
      openBreakdown([
        t('a', 'stopped', 'closed', '2026-12-13T09:00:00.000Z'),
        t('b', 'stopped', 'working', '2026-12-12T09:00:00.000Z'),
        t('c', 'task', 'open', '2026-12-13T10:00:00.000Z'),
        t('d', 'stopped', 'open', '2026-12-13T08:00:00.000Z'),
      ]),
    ).toEqual({ ticketId: 'd', ref: 'D' });
    expect(openBreakdown(null)).toBeNull();
    expect(openBreakdown([])).toBeNull();
  });
});
