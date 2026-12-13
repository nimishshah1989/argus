import { z } from 'zod';
import { calendarDay as day } from './plant-settings.js';

/**
 * The insight layer's replies (docs/plan/insights.md): `GET /analytics/insights` and `POST /analytics/interventions`.
 * The action-inbox item is pinned field by field (ADR 0071's `InboxItem`, which the screens read); each insight is
 * pinned to its `basis` and kept open beyond it, because its own shape is the domain's (`@uptimo/domain/insights`).
 */
export const insightBasisSchema = z
  .object({
    rows: z.number().int().nonnegative(),
    needed: z.number().int().nonnegative(),
    enough: z.boolean(),
    from: day,
    to: day,
  })
  .strict();

const withBasis = z.object({ basis: insightBasisSchema }).passthrough();

export const insightInboxItemSchema = z
  .object({
    id: z.string().min(1),
    kind: z.enum([
      'bounce-back',
      'spares-wait',
      'vendor-wait',
      'single-technician',
      'warranty-claim',
      'pm-drift',
      'data-gap',
    ]),
    tone: z.enum(['loss', 'risk', 'decide', 'plan']),
    entities: z.array(
      z
        .object({
          kind: z.enum(['machine', 'ticket', 'person']),
          id: z.string(),
          label: z.string(),
        })
        .strict(),
    ),
    title: z.string().min(1),
    why: z.string(),
    size: z
      .object({ hoursMonth: z.number().nullable(), rupeesYear: z.number().nullable() })
      .strict(),
    action: z.object({ label: z.string().min(1), destination: z.string().min(1) }).strict(),
    owner: z.null(),
    status: z.literal('open'),
    source: z.string().min(1),
  })
  .strict();

export const insightsReplySchema = z
  .object({
    asOf: day,
    downtimeSplit: withBasis,
    waits: withBasis,
    firstFix: withBasis,
    responseHours: withBasis,
    reliabilityAdvice: z.record(z.string(), z.object({ sentence: z.string() }).passthrough()),
    coverage: withBasis,
    pmEffect: withBasis,
    failureModes: withBasis,
    pmDrift: withBasis,
    changes: z.array(z.object({ interventionId: z.string(), verdict: z.string() }).passthrough()),
    coverClaims: withBasis,
    handover: withBasis,
    dataHealth: withBasis,
    inbox: z.array(insightInboxItemSchema),
  })
  .strict();

export const interventionReplySchema = z
  .object({
    id: z.string().uuid(),
    machine_id: z.string().uuid().nullable(),
    pm_plan_id: z.string().uuid().nullable(),
    changed_on: day,
    control: z.array(z.string()),
    after: z.object({ what: z.string() }).strict(),
  })
  .strict();

export type InsightsReply = z.infer<typeof insightsReplySchema>;
