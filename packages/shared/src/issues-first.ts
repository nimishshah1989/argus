import { z } from 'zod';

/**
 * The issues-first contract (ADR 0071). Every analytics figure that wants a place on a page speaks one of two
 * shapes: an `InboxItem` for Today's one action list, or `PageSlots` for a page's four layers (verdict, Fix first,
 * the one chart, All the numbers). The engine fills them (UX-RULES rule 29); a screen only prints them.
 */

/**
 * A thing an item or card names: shown as an entity chip, opened in the drawer (a ticket opens on the desk). A part, a
 * vendor or a wait reason has no page of its own, so it is named in the title or `why`, not as an entity.
 */
export const ENTITY_KINDS = ['machine', 'cell', 'person', 'decision', 'ticket'] as const;
export const entityRefSchema = z
  .object({ kind: z.enum(ENTITY_KINDS), id: z.string().min(1) })
  .strict();
export type EntityRefContract = z.infer<typeof entityRefSchema>;

/** The meanings a tag may carry (UX-RULES rule 20). `gain` is for good news only. */
export const TONES = ['loss', 'risk', 'decide', 'plan', 'gain'] as const;
export const toneSchema = z.enum(TONES);
export type Tone = z.infer<typeof toneSchema>;

/** What a press does: a label and an app route (a `destinations.ts` target or a drawer link). */
export const actionSchema = z
  .object({ label: z.string().min(1).max(60), to: z.string().startsWith('/') })
  .strict();
export type ItemAction = z.infer<typeof actionSchema>;

/** How big it is. Either may be unknown; Today ranks by rupees a year, then hours a month. */
export const sizeSchema = z
  .object({
    hoursMonth: z.number().nonnegative().finite().nullable(),
    rupeesYear: z.number().nonnegative().finite().nullable(),
  })
  .strict();
export type ItemSize = z.infer<typeof sizeSchema>;

/** Kinds Today's inbox knows. New figures add a kind here, never a section of their own. */
export const INBOX_KINDS = [
  'decision',
  'nudge',
  'unowned-action',
  'bounce-back',
  'spares-wait',
  'vendor-wait',
  'single-technician',
  'warranty-claim',
  'pm-drift',
  'data-gap',
] as const;
export const inboxKindSchema = z.enum(INBOX_KINDS);
export type InboxKind = z.infer<typeof inboxKindSchema>;

/** The four statuses an item carries, as the Action Center's filters. */
export const INBOX_STATUSES = ['open', 'acknowledged', 'snoozed', 'resolved'] as const;
export const inboxStatusSchema = z.enum(INBOX_STATUSES);

/** One row of Today's "Needs you" list. */
export const inboxItemSchema = z
  .object({
    id: z.string().min(1),
    kind: inboxKindSchema,
    tone: toneSchema,
    entities: z.array(entityRefSchema),
    title: z.string().min(1).max(120),
    why: z.string().max(200),
    size: sizeSchema,
    action: actionSchema,
    owner: z.string().nullable(),
    status: inboxStatusSchema,
    /** The figure key that raised it, so the Guide can explain it. */
    source: z.string().min(1),
  })
  .strict();
export type InboxItem = z.infer<typeof inboxItemSchema>;

/** Today's order: rupees a year, then hours a month, biggest first; unknown sizes last; then id for a stable tie. */
export function byStake(a: InboxItem, b: InboxItem): number {
  const key = (x: number | null) => (x === null ? -1 : x);
  return (
    key(b.size.rupeesYear) - key(a.size.rupeesYear) ||
    key(b.size.hoursMonth) - key(a.size.hoursMonth) ||
    a.id.localeCompare(b.id)
  );
}

/** One "Fix first" card. `breach` names the target or trend it broke: no breach, no card (rule 60 as amended). */
export const fixCardSchema = z
  .object({
    tag: z.string().min(1).max(40),
    tone: toneSchema,
    title: z.string().min(1).max(120),
    size: z.string().min(1).max(24),
    sizeSub: z.string().max(60),
    why: z.string().max(240),
    entities: z.array(entityRefSchema),
    action: actionSchema,
    breach: z.string().min(1),
  })
  .strict();
export type FixCard = z.infer<typeof fixCardSchema>;

/** A page's four layers. At most three cards; none when nothing breaches (the screen prints its all-normal line). */
export const pageSlotsSchema = z
  .object({
    verdict: z.object({ text: z.string().min(1), tone: toneSchema.nullable() }).strict(),
    fixFirst: z.array(fixCardSchema).max(3),
    /** Null on a page whose approved wireframe draws no chart (the Machines register, S03). */
    explore: z
      .object({
        measures: z.array(z.string().min(1)).min(1),
        groups: z.array(z.string().min(1)).min(1),
        measure: z.string().min(1),
        group: z.string().min(1),
      })
      .strict()
      .refine((e) => e.measures.includes(e.measure) && e.groups.includes(e.group), {
        message: 'the default measure and group must be among the switches',
      })
      .nullable(),
    /** The tables behind "All the numbers", by title, in order. */
    allNumbers: z.array(z.string().min(1)),
  })
  .strict();
export type PageSlots = z.infer<typeof pageSlotsSchema>;
