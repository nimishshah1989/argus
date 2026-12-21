import { z } from 'zod';
import { apiError, figuresDay, type FiguresReply } from '@uptimo/shared';
import {
  checklistCount,
  HEAVY_FIGURES,
  isHeavyFigure,
  packIds,
  type HeavyFigure,
} from '@uptimo/shared/figures-parts';
import { contract } from '../../kernel/index.js';

/**
 * Which part of the figures a read asks for (ADR 0262): `light` (every figure but the heavy page figures, each list of
 * ids once, and the records-to-fix count), `meta` (the count and the reply's dates, no figure), or one heavy
 * figure by its key. No part is the whole reply, as before, so a
 * browser still running the older app reads what it always read.
 */
export const FIGURES_PARTS = ['light', 'meta', ...HEAVY_FIGURES] as const;
export type FiguresPart = 'light' | 'meta' | HeavyFigure;

export const FIGURES_READ = contract({
  query: z.object({
    asOf: figuresDay.optional(),
    years: z.string().optional(),
    part: z.enum(FIGURES_PARTS).optional(),
  }),
});

/** 422 on a part the read does not have; null when it is one, or none was asked for. */
export function partProblem(part: unknown) {
  if (part === undefined || (FIGURES_PARTS as readonly unknown[]).includes(part)) return null;
  return apiError('validation', `Use one of: ${FIGURES_PARTS.join(', ')}`, 'part');
}

/** The reply cut to the part asked for; the whole reply when none was. */
export function inPart(reply: FiguresReply, part: FiguresPart | undefined): FiguresReply {
  if (part === undefined) return reply;
  if (part !== 'light' && part !== 'meta')
    return packIds({ ...reply, figures: reply.figures.filter((f) => f.key === part) });
  const checklist = reply.figures.find((figure) => figure.key === 'data-checklist');
  const count = checklist?.status === 'ready' ? checklistCount(checklist.value) : null;
  // `meta`: no figure at all, for the shell around a screen (the header's count and the year picker).
  if (part === 'meta') return { ...reply, figures: [], checklistCount: count };
  return packIds({
    ...reply,
    figures: reply.figures.filter((figure) => !isHeavyFigure(figure.key)),
    checklistCount: count,
  });
}
