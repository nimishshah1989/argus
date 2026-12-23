import { z } from 'zod';

/**
 * Reports from inside the app (ADR 0285): a problem, a new idea or a change to something that exists, with up to
 * three pictures. Kept by the server first, then filed as an issue in the team's private GitHub repository.
 */

export const FEEDBACK_KINDS = ['bug', 'feature', 'change'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_MAX_SHOTS = 3;
/** One picture after the phone shrinks it; the server refuses more. */
export const FEEDBACK_SHOT_MAX_BYTES = 1_500_000;
export const FEEDBACK_TEXT_MIN = 3;
export const FEEDBACK_TEXT_MAX = 4000;
/** The longest side a picture is shrunk to before it is sent. */
export const FEEDBACK_SHOT_MAX_SIDE = 1600;

const shot = z.object({
  /** The picture's bytes, base64 (no `data:` prefix). Its type is read from its first bytes, not from a name. */
  data: z
    .string()
    .min(8)
    .max(Math.ceil((FEEDBACK_SHOT_MAX_BYTES * 4) / 3) + 4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/),
});

export const feedbackCreateSchema = z
  .object({
    /** The phone's own key for this report: sending it again returns the same report. */
    clientKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
    kind: z.enum(FEEDBACK_KINDS),
    description: z.string().trim().min(FEEDBACK_TEXT_MIN).max(FEEDBACK_TEXT_MAX),
    /** The address the person came from (path and query), as the app knew it. */
    page: z.string().trim().min(1).max(500).nullable(),
    /** Browser, system and screen size, as the app read them. */
    device: z.string().trim().min(1).max(300).nullable(),
    shots: z.array(shot).max(FEEDBACK_MAX_SHOTS),
  })
  .strict();
export type FeedbackCreate = z.infer<typeof feedbackCreateSchema>;

export const FEEDBACK_STATES = ['waiting', 'sent'] as const;

export const feedbackRowSchema = z.object({
  id: z.guid(),
  kind: z.enum(FEEDBACK_KINDS),
  description: z.string(),
  page: z.string().nullable(),
  shots: z.number().int().min(0).max(FEEDBACK_MAX_SHOTS),
  createdAt: z.string(),
  /** waiting: kept here, not yet with the team; sent: the team has it. */
  state: z.enum(FEEDBACK_STATES),
  sentAt: z.string().nullable(),
  /** The team's number for it once sent (the issue number); the private link itself is not shown. */
  number: z.number().int().positive().nullable(),
});
export type FeedbackRow = z.infer<typeof feedbackRowSchema>;

export const feedbackMineSchema = z.object({ rows: z.array(feedbackRowSchema) });
export type FeedbackMine = z.infer<typeof feedbackMineSchema>;

/** What the form shows under "Sent with your report", filled by the server for this login. */
export const feedbackContextSchema = z.object({
  name: z.string().nullable(),
  role: z.string(),
  plant: z.string(),
  appVersion: z.string().nullable(),
  /** False while the server holds reports (no key, a public repository, GitHub refusing): they are kept and wait. */
  sending: z.boolean(),
});
export type FeedbackContext = z.infer<typeof feedbackContextSchema>;

export const feedbackMineReplySchema = feedbackMineSchema.extend({
  context: feedbackContextSchema,
});
export type FeedbackMineReply = z.infer<typeof feedbackMineReplySchema>;

const P = '/api/v1/feedback';
export const FEEDBACK_REPLIES = {
  [`POST ${P}`]: feedbackRowSchema,
  [`GET ${P}/mine`]: feedbackMineReplySchema,
} as const;
