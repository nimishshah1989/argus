import { z } from 'zod';
import { MESSAGE_BODY_MAX } from './work-model.js';

/**
 * The conversation routes (ADR 0125): rooms an admin makes and direct chats between two people. What a person may
 * send, and what the server answers. Names are shown to readers who may see the thread and are never stored in a
 * message's payload (ids only).
 */

const id = z.string().uuid();
const iso = z.string();
const body = z
  .string()
  .trim()
  .min(1, 'Write a message')
  .max(MESSAGE_BODY_MAX, `Use ${MESSAGE_BODY_MAX} characters or fewer`);

/** The most people one message can mention. */
export const MENTIONS_MAX = 20;
/** How long the author may edit or withdraw a message. An admin may withdraw at any time. */
export const MESSAGE_EDIT_MINUTES = 15;

/** `POST /conversation/rooms`: a room, made by an admin; the admin is in it too. */
export const roomCreateSchema = z
  .object({
    title: z.string().trim().min(1, 'Give the room a name').max(120, 'Use 120 characters or fewer'),
    memberIds: z.array(id).max(300),
    /** Only the room's admins post (ADR 0127). */
    announce: z.boolean().optional(),
  })
  .strict();
export type RoomCreate = z.infer<typeof roomCreateSchema>;

/** `POST /conversation/threads/:id/messages`: `clientKey` is made on the phone, so a retry is stored once. */
export const messageSendSchema = z
  .object({
    body,
    clientKey: z.string().min(1).max(80),
    mentions: z.array(id).max(MENTIONS_MAX).optional(),
  })
  .strict();
export type MessageSend = z.infer<typeof messageSendSchema>;

/** `PUT /conversation/threads/:id/messages/:messageId`. */
export const messageEditSchema = z.object({ body }).strict();

/** `PUT /conversation/threads/:id/read`: the newest message the reader has seen. */
export const readMarkSchema = z
  .object({ seq: z.number().int().min(0).max(2_147_483_647) })
  .strict();

/** `PUT /conversation/threads/:id/mute`. */
export const muteSchema = z.object({ muted: z.boolean() }).strict();

/** `PUT /conversation/delivered`: how many chats' received marks moved. */
export const deliveredReplySchema = z.object({ chats: z.number().int().min(0) }).strict();

/**
 * One event on `GET /conversation/stream` (ADR 0128, 0129): which chat to read again, who is typing in a chat, or
 * that someone's Chat screen opened or closed. Never a message text.
 */
export const liveEventSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['message', 'read', 'thread']), threadId: id }).strict(),
  z.object({ kind: z.literal('typing'), threadId: id, personId: id }).strict(),
  z.object({ kind: z.literal('online'), personId: id }).strict(),
]);
export type LiveEvent = z.infer<typeof liveEventSchema>;

/** `PUT /conversation/threads/:id/typing` (ADR 0129): how many other members were told. */
export const typingReplySchema = z.object({ told: z.number().int().min(0) }).strict();

/** `GET /conversation/online`: the people of the plant with Chat open now (ADR 0129). */
export const onlineReplySchema = z.object({ people: z.array(id) }).strict();
export type OnlineReply = z.infer<typeof onlineReplySchema>;

/** `PUT /conversation/threads/:id/announce`: a room's manager makes it announcements-only, or ordinary again. */
export const announceSchema = z.object({ announce: z.boolean() }).strict();

/** `POST /conversation/threads/:id/members`. */
export const memberAddSchema = z.object({ personId: id }).strict();

export const threadSummarySchema = z
  .object({
    id,
    kind: z.enum(['room', 'direct', 'ticket', 'machine']),
    title: z.string(),
    /** The ticket or machine a work chat is about (ADR 0156), for a link to its page; null otherwise. */
    workId: id.nullable(),
    /** A ticket chat's ticket as it stands now, for its status colour (ADR 0160); null for every other chat. */
    ticket: z
      .object({
        kind: z.enum(['stopped', 'support', 'general']),
        status: z.enum(['open', 'working', 'waiting', 'closed', 'cancelled']),
        running: z.boolean(),
        /** The lead and the crew still on it (ADR 0161). */
        onIt: z.array(id),
        /** Who a supervisor asked to take it (ADR 0162). */
        assignedTo: id.nullable(),
      })
      .nullable(),
    unread: z.number().int().min(0),
    muted: z.boolean(),
    announce: z.boolean(),
    lastBody: z.string().nullable(),
    lastAt: iso.nullable(),
  })
  .strict();
export type ThreadSummary = z.infer<typeof threadSummarySchema>;

export const threadsReplySchema = z
  .object({ canCreateRoom: z.boolean(), threads: z.array(threadSummarySchema) })
  .strict();
export type ThreadsReply = z.infer<typeof threadsReplySchema>;

/** A photo or document on a message (ADR 0125): its bytes are read through `GET .../files/:fileId`. */
export const attachmentSchema = z
  .object({
    id,
    kind: z.enum(['photo', 'document']),
    name: z.string(),
    mime: z.string(),
    size: z.number().int().min(0),
  })
  .strict();
export type Attachment = z.infer<typeof attachmentSchema>;

/** The most bytes one upload may carry (a document; a photo is held to 5 MB by the files module). */
export const UPLOAD_MAX_BYTES = 10_485_760;

/**
 * One message. A withdrawn message has `body` null and `deleted` true. `readBy` of `recipients` is how many of the other
 * members have read it: one tick when none, two when some, blue when all (the screen draws it).
 */
export const messageSchema = z
  .object({
    id,
    seq: z.number().int().min(1),
    kind: z.enum(['text', 'system']),
    authorPersonId: id.nullable(),
    authorName: z.string().nullable(),
    body: z.string().nullable(),
    edited: z.boolean(),
    deleted: z.boolean(),
    mentions: z.array(id),
    createdAt: iso,
    readBy: z.number().int().min(0),
    /** How many of the other members' phones have received it (ADR 0128); at least `readBy`. */
    deliveredTo: z.number().int().min(0),
    recipients: z.number().int().min(0),
    files: z.array(attachmentSchema),
    /** A system line in a ticket's chat: the ticket event it tells (`start`, `close`, ...), ADR 0160; else null. */
    event: z.string().nullable(),
    /** On an `assign` line: who was asked to take the ticket (ADR 0162); else null. */
    eventPersonId: id.nullable(),
  })
  .strict();
export type Message = z.infer<typeof messageSchema>;

export const messagesReplySchema = z
  .object({
    thread: threadSummarySchema.extend({
      lastReadSeq: z.number().int().min(0),
      canPost: z.boolean(),
      canManage: z.boolean(),
    }),
    messages: z.array(messageSchema),
  })
  .strict();
export type MessagesReply = z.infer<typeof messagesReplySchema>;

export const memberSchema = z
  .object({ personId: id, name: z.string(), role: z.enum(['member', 'admin']) })
  .strict();
export const membersReplySchema = z.object({ members: z.array(memberSchema) }).strict();
export type MembersReply = z.infer<typeof membersReplySchema>;

/** `GET /conversation/people`: who a chat can be started with. */
export const chatPeopleReplySchema = z
  .object({ people: z.array(z.object({ id, name: z.string() }).strict()) })
  .strict();
export type ChatPeopleReply = z.infer<typeof chatPeopleReplySchema>;

const P = '/api/v1/conversation';

/** Reply schema of each conversation route, spread into `REPLY_SCHEMAS`. */
export const CONVERSATION_REPLIES = {
  [`GET ${P}/threads`]: threadsReplySchema,
  [`GET ${P}/people`]: chatPeopleReplySchema,
  [`POST ${P}/rooms`]: threadSummarySchema,
  [`PUT ${P}/direct/:personId`]: threadSummarySchema,
  [`PUT ${P}/work/ticket/:workId`]: threadSummarySchema,
  [`PUT ${P}/work/machine/:workId`]: threadSummarySchema,
  [`GET ${P}/threads/:id/messages`]: messagesReplySchema,
  [`POST ${P}/threads/:id/messages`]: messageSchema,
  [`PUT ${P}/threads/:id/messages/:messageId`]: messageSchema,
  [`DELETE ${P}/threads/:id/messages/:messageId`]: messageSchema,
  [`PUT ${P}/threads/:id/read`]: threadSummarySchema,
  [`PUT ${P}/threads/:id/mute`]: threadSummarySchema,
  [`PUT ${P}/threads/:id/announce`]: threadSummarySchema,
  [`PUT ${P}/delivered`]: deliveredReplySchema,
  [`GET ${P}/stream`]: null,
  [`PUT ${P}/threads/:id/typing`]: typingReplySchema,
  [`GET ${P}/online`]: onlineReplySchema,
  [`GET ${P}/threads/:id/members`]: membersReplySchema,
  [`POST ${P}/threads/:id/members`]: membersReplySchema,
  [`DELETE ${P}/threads/:id/members/:personId`]: membersReplySchema,
  [`POST ${P}/threads/:id/files`]: messageSchema,
  [`GET ${P}/threads/:id/files/:fileId`]: null,
} as const;
