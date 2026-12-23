import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { realT } from '../printed-page/test-support.js';
import { fixtureInput } from './fixture.js';
import { ticketModel } from './adapter.js';

/** A PM job is called by its machine: its number comes only when the report is handed over (ADR 0276). */
describe('what a PM job’s page is called', () => {
  const titled = (over: Partial<ReturnType<typeof fixtureInput>['detail']['ticket']>) => {
    const input = fixtureInput();
    const ticket = { ...input.detail.ticket, kind: 'general' as const, ...over };
    return ticketModel({ ...input, detail: { ...input.detail, ticket } }, realT);
  };
  const machine = ticketModel(fixtureInput(), realT).title;

  it('leads with the machine and says nothing about a missing number', () => {
    expect(titled({ raisedChannel: 'pm', ref: 'PMD-0007' }).title).toBe(`${machine} · PM job`);
  });

  it('carries the number once it has one', () => {
    expect(titled({ raisedChannel: 'pm', ref: 'PM-0003' }).title).toBe(`${machine} · PM-0003`);
  });

  it('says its stage in the PM flow board’s words until it is over', () => {
    const stage = (status: 'open' | 'working' | 'waiting' | 'closed') => {
      const model = titled({ raisedChannel: 'pm', ref: 'PMD-0007', status });
      return [model.stage?.text, model.chips.map((one) => one.text).join()];
    };
    expect(stage('open')).toEqual(['Scheduled', '']);
    expect(stage('working')).toEqual(['Being worked', '']);
    expect(stage('waiting')).toEqual(['Paused', '']);
    expect(stage('closed')[0]).toBeUndefined();
    expect(stage('closed')[1]).toContain('Closed');
  });

  it('keeps other general work under its own number', () => {
    expect(titled({ raisedChannel: 'desk', ref: 'WR-51457' }).title).toBe('WR-51457');
  });
});
