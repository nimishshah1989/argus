import { z } from 'zod';
import { isoDateTimeSchema } from './ticket-reply.js';

/**
 * The part and fault reader learning from people's checks (ADR 0331): the plant's approved words, the drafts the
 * checks support with their test on checked breakdowns, the decisions taken, and accuracy per field and month.
 */
const learnKind = z.enum(['system', 'part', 'fault']);
const ruleKind = z.enum(['system', 'part', 'fault', 'action']);
const word = z
  .string()
  .min(3)
  .max(40)
  .regex(/^[\p{L}\p{N}]+( [\p{L}\p{N}]+)?$/u);
const code = z.string().min(1).max(20);
const count = z.number().int().min(0);

export const plantRuleSchema = z.object({ kind: ruleKind, word, code }).strict();

/** `GET /fault-codes/rules`: the words this plant approved, read before the reader's own lists. */
export const plantRulesReplySchema = z.object({ rules: z.array(plantRuleSchema) }).strict();
export type PlantRulesReply = z.infer<typeof plantRulesReplySchema>;

const replaySchema = z.object({ fixes: count, breaks: count, checked: count }).strict();

export const ruleDraftSchema = z
  .object({
    kind: learnKind,
    word,
    code,
    corrections: count,
    people: count,
    share: z.number().min(0).max(1),
    replay: replaySchema,
  })
  .strict();
export type RuleDraftRow = z.infer<typeof ruleDraftSchema>;

export const ruleDecisionSchema = z
  .object({
    kind: ruleKind,
    word,
    code,
    decision: z.enum(['approved', 'rejected']),
    decidedBy: z.string(),
    decidedAt: isoDateTimeSchema,
    corrections: count,
    people: count,
    replay: replaySchema,
  })
  .strict();
export type RuleDecisionRow = z.infer<typeof ruleDecisionSchema>;

export const accuracyRowSchema = z
  .object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    kind: learnKind,
    agreed: count,
    corrected: count,
    missed: count,
    rightFirstTime: z.number().min(0).max(1).nullable(),
  })
  .strict();

/** `GET /fault-codes/learning`: what the checks teach, for the plant to decide on. */
export const faultLearningReplySchema = z
  .object({
    checks: count,
    canDecide: z.boolean(),
    drafts: z.array(ruleDraftSchema),
    decisions: z.array(ruleDecisionSchema),
    accuracy: z.array(accuracyRowSchema),
  })
  .strict();
export type FaultLearning = z.infer<typeof faultLearningReplySchema>;

/** `POST /fault-codes/rules`: approve or reject one draft the checks support now. */
export const ruleDecisionBodySchema = z
  .object({ kind: learnKind, word, code, decision: z.enum(['approved', 'rejected']) })
  .strict();
export type RuleDecisionBody = z.infer<typeof ruleDecisionBodySchema>;
