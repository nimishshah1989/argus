import { describe, expect, it } from 'vitest';
import { detailEn } from '@uptimo/shared/i18n/detail.en';
import { ticketEn } from '@uptimo/shared/i18n/ticket.en';
import { EVENT_LABEL_KEYS, eventLabelKey } from './adapter-history.js';

/** Bhaven's note D11: the ticket history speaks in words, never in the system's event names. */
describe('ticket history words', () => {
  const task = (stage: 'left' | 'done') => ({
    type: 'task',
    task: { id: 't1', ref: 'WR-0183', stage, expectedOn: null, downMin: null },
  });

  it('says Task created when a task is left and Task done when it is finished', () => {
    expect(ticketEn[eventLabelKey(task('left')) as keyof typeof ticketEn]).toBe('Task created');
    expect(detailEn[eventLabelKey(task('done')) as keyof typeof detailEn]).toBe('Task done');
  });

  it("puts production's answer in plain words", () => {
    expect(eventLabelKey({ type: 'handback_confirm' })).toBe('detail.timeline.handbackConfirm');
    expect(eventLabelKey({ type: 'handback_dispute' })).toBe('detail.timeline.handbackDispute');
  });

  it('never shows a raw event name, even for a type it has no words for', () => {
    expect(eventLabelKey({ type: 'something_new' })).not.toContain('_');
  });

  it('has the words for every type of the domain log', () => {
    const types = [
      'down',
      'start',
      'pickup',
      'pause',
      'resume',
      'transfer',
      'update',
      'join',
      'leave',
      'running',
      'stopped',
      'close',
      'cancel',
      'restore',
      'edit',
      'report',
      'upgrade_kind',
      'lead',
      'tag_add',
      'tag_remove',
      'acknowledge',
      'assign',
      'handback_confirm',
      'handback_dispute',
      'escalate',
      'escalation_ack',
      'task',
      'lockout_confirmed',
    ];
    expect(types.filter((type) => !EVENT_LABEL_KEYS[type])).toEqual([]);
  });
});
