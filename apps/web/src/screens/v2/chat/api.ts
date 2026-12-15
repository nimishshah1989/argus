import type {
  ChatPeopleReply,
  MembersReply,
  Message,
  MessagesReply,
  ThreadSummary,
  ThreadsReply,
} from '@uptimo/shared';
import { blobOf, downloadFile, http } from '../../../data/index.js';

/** The conversation routes (ADR 0126). */
const P = '/api/v1/conversation';
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined
    ? {}
    : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
});

export const THREADS_KEY = ['chat', 'threads'] as const;
export const messagesKey = (id: string) => ['chat', 'messages', id] as const;
export const membersKey = (id: string) => ['chat', 'members', id] as const;
export const PEOPLE_KEY = ['chat', 'people'] as const;

export const getThreads = (): Promise<ThreadsReply> => http(`${P}/threads`);
export const getPeople = (): Promise<ChatPeopleReply> => http(`${P}/people`);
export const getMessages = (id: string): Promise<MessagesReply> =>
  http(`${P}/threads/${id}/messages`);
export const getMembers = (id: string): Promise<MembersReply> => http(`${P}/threads/${id}/members`);

export const openDirect = (personId: string): Promise<ThreadSummary> =>
  http(`${P}/direct/${personId}`, json('PUT'));
export const createRoom = (body: {
  title: string;
  memberIds: string[];
  announce: boolean;
}): Promise<ThreadSummary> => http(`${P}/rooms`, json('POST', body));
export const send = (
  id: string,
  body: { body: string; clientKey: string; mentions: string[] },
): Promise<Message> => http(`${P}/threads/${id}/messages`, json('POST', body));
export const edit = (id: string, messageId: string, body: string): Promise<Message> =>
  http(`${P}/threads/${id}/messages/${messageId}`, json('PUT', { body }));
export const withdraw = (id: string, messageId: string): Promise<Message> =>
  http(`${P}/threads/${id}/messages/${messageId}`, json('DELETE'));
export const markRead = (id: string, seq: number): Promise<ThreadSummary> =>
  http(`${P}/threads/${id}/read`, json('PUT', { seq }));
export const setMute = (id: string, muted: boolean): Promise<ThreadSummary> =>
  http(`${P}/threads/${id}/mute`, json('PUT', { muted }));
export const setAnnounce = (id: string, announce: boolean): Promise<ThreadSummary> =>
  http(`${P}/threads/${id}/announce`, json('PUT', { announce }));
export const addMember = (id: string, personId: string): Promise<MembersReply> =>
  http(`${P}/threads/${id}/members`, json('POST', { personId }));
export const removeMember = (id: string, personId: string): Promise<MembersReply> =>
  http(`${P}/threads/${id}/members/${personId}`, json('DELETE'));

/** A photo or document goes up as raw bytes; the server decides what it is from its first bytes. */
export const upload = (
  id: string,
  file: Blob,
  meta: { name: string; key: string },
): Promise<Message> =>
  http(`${P}/threads/${id}/files?clientKey=${encodeURIComponent(meta.key)}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(meta.name),
    },
    body: file,
  });

const fileUrl = (id: string, fileId: string) => `${P}/threads/${id}/files/${fileId}`;
export const fileKey = (fileId: string) => ['chat', 'file', fileId] as const;

/** A photo's bytes as a page-local address for an <img>; the caller lets it go when done. */
export async function photoUrl(id: string, fileId: string): Promise<string> {
  return URL.createObjectURL(await blobOf(fileUrl(id, fileId)));
}

export const saveFile = (id: string, fileId: string, name: string): Promise<void> =>
  downloadFile(fileUrl(id, fileId), name);

/** The live stream (ADR 0128) and the "this phone has them" mark that turns ticks to Delivered. */
export const STREAM_PATH = `${P}/stream`;
export const markDelivered = (): Promise<{ chats: number }> => http(`${P}/delivered`, json('PUT'));

/** Typing and online (ADR 0129): nothing stored, carried on the live stream. */
export const ONLINE_KEY = ['chat', 'online'] as const;
export const sendTyping = (id: string): Promise<{ told: number }> =>
  http(`${P}/threads/${id}/typing`, json('PUT'));
export const getOnline = (): Promise<{ people: string[] }> => http(`${P}/online`);

/** The chat of a ticket or machine (ADR 0156), made on first use; opening it makes the reader a member. */
export const workKey = (kind: 'ticket' | 'machine', workId: string) =>
  ['chat', 'work', kind, workId] as const;
export const openWork = (kind: 'ticket' | 'machine', workId: string): Promise<ThreadSummary> =>
  http(`${P}/work/${kind}/${workId}`, json('PUT'));
