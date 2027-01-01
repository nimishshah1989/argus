import { PRODUCT_NAME } from '@uptimo/shared/product';

/**
 * What each kind of message says. A row stores the kind and ids only; the words are chosen here, at send time.
 * Rich text (ticket ref, machine code) would need `tickets`, which this module may not call, so a push names the
 * ticket by id and the app shows the details when it opens.
 */
export const KINDS = {
  'breakdown.new': 'New breakdown',
  'complaint.fixed': 'Complaint fixed',
  'handback.disputed': 'Fix sent back',
  'escalation.step': 'A ticket needs attention',
  'register.due': 'Register item due',
  // The planned PM dates (ADR 0095). A row holds no ticket, and the payload carries `kind`; the phone's service worker
  // does not read it yet, so a tap opens the desk.
  'pm.notice': 'A planned PM needs production to confirm its date',
  'pm.confirmed': 'Production confirmed a planned PM',
  'pm.date_proposed': 'Production named another date for a planned PM',
  'pm.moved': 'Maintenance moved a planned PM to another date',
  'pm.assigned': 'You are on a planned PM',
  'pm.unconfirmed': 'A PM planned for today is not confirmed by production',
  // ADR 0276: a locked PM's day has come; no job is raised until a person starts it.
  'pm.due': 'A PM you are on is due today',
  // Chat (ADR 0155): never the text, the sender or the chat's name, which a lock screen would show to anyone.
  'chat.message': 'New chat message',
  // ADR 0162: a supervisor asked this person to take a ticket; a tap opens the ticket.
  'ticket.assigned': 'You were asked to take a ticket',
  // ADR 0185: an emergency was raised. The lock screen says only that; the app shows where and what on opening.
  'emergency.raised': `EMERGENCY. Open ${PRODUCT_NAME} now.`,
  // ADR 0340: a worker's floor phone stopped reporting, was ended without the exit code, or lost its protection. Never
  // the name on the lock screen; the Floor phones page shows who and what.
  'floor.alert': 'A floor phone needs a look',
  // ADR 0431: never the person, the dates or the reason, which a lock screen would show to anyone.
  'leave.waiting': 'A leave request waits for you',
  'leave.decided': 'Your leave request was answered',
  'push.test': 'Push works',
} as const;

export type NotifyKind = keyof typeof KINDS;

export interface PushPayload {
  title: string;
  body: string;
  kind: string;
  ticketId?: string;
}

export function pushPayload(kind: string, ticketId: string | null): PushPayload {
  const body = kind in KINDS ? KINDS[kind as NotifyKind] : 'A ticket changed.';
  const title = kind.startsWith('emergency.') ? 'EMERGENCY' : 'UPTIMO';
  return { title, body, kind, ...(ticketId ? { ticketId } : {}) };
}
