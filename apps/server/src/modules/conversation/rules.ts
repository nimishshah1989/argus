import { MESSAGE_EDIT_MINUTES } from '@uptimo/shared';

/** How long the author keeps the right to edit or withdraw a message (ADR 0125 decision 10). */
export const EDIT_WINDOW_MS = MESSAGE_EDIT_MINUTES * 60_000;

/** A person's standing in one thread: their row in `thread_member`, or null when they are not in it. */
export interface Standing {
  role: 'member' | 'admin';
  lastReadSeq: number;
  muted: boolean;
  joinedAt: Date;
}

export interface Authored {
  authorPersonId: string | null;
  kind: 'text' | 'system';
  deleted: boolean;
  createdAt: Date;
}

const withinWindow = (message: Authored, now: Date): boolean =>
  now.getTime() - message.createdAt.getTime() <= EDIT_WINDOW_MS;

/** Only the author, only a text message still standing, only inside the window. */
export function mayEdit(message: Authored, personId: string, now: Date): boolean {
  return (
    message.kind === 'text' &&
    !message.deleted &&
    message.authorPersonId === personId &&
    withinWindow(message, now)
  );
}

/** The author inside the window, or an admin at any time (a system line is never withdrawn). */
export function mayWithdraw(
  message: Authored,
  { personId, isAdmin, now }: { personId: string; isAdmin: boolean; now: Date },
): boolean {
  if (message.kind !== 'text' || message.deleted) return false;
  return isAdmin || (message.authorPersonId === personId && withinWindow(message, now));
}

/** Who may add and remove people in a room: an admin of the plant, or one of the room's own admins. */
export function mayManageMembers(standing: Standing | null, canManage: boolean): boolean {
  return canManage || standing?.role === 'admin';
}

/** One short line of a message for the chat list, never longer than 80 characters. */
export function preview(body: string | null, deleted: boolean): string | null {
  if (deleted) return null;
  if (body === null) return null;
  const line = body.replace(/\s+/g, ' ').trim();
  return line.length > 80 ? `${line.slice(0, 79)}…` : line;
}
