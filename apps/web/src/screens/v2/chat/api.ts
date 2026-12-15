import type {
  ChatPeopleReply,
  MembersReply,
  Message,
  MessagesReply,
  ThreadSummary,
  ThreadsReply,
} from '@uptimo/shared';
import { http } from '../../../data/index.js';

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
export const createRoom = (body: { title: string; memberIds: string[] }): Promise<ThreadSummary> =>
  http(`${P}/rooms`, json('POST', body));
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
export const addMember = (id: string, personId: string): Promise<MembersReply> =>
  http(`${P}/threads/${id}/members`, json('POST', { personId }));
export const removeMember = (id: string, personId: string): Promise<MembersReply> =>
  http(`${P}/threads/${id}/members/${personId}`, json('DELETE'));
