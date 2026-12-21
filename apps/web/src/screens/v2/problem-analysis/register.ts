import type { ScreenEntry } from '../data.js';
import type { ProblemAnalysisModel } from './model.js';

declare module '../data.js' {
  interface Screens {
    'problem-analysis': { params: Record<string, never>; model: ProblemAnalysisModel };
  }
}

export const screen: ScreenEntry<'problem-analysis'> = {
  key: 'problem-analysis',
  provider: async (_, { client }) => {
    const [
      { liveReply, catalogue },
      { problemAnalysisFromReply },
      { requireComputed },
      moved,
      live,
    ] = await Promise.all([
      import('../figures/live.js'),
      import('./live.js'),
      import('../figures/computed.js'),
      import('../dashboard/moved.js'),
      import('../dashboard/live.js'),
    ]);
    const reply = await liveReply(client, ['a10-problems']);
    requireComputed(reply, 'a10-problems');
    // ADR 0078: the costliest problems moved here from Today, built from the same reply.
    const facts = await live.movedFacts(client, reply);
    return problemAnalysisFromReply(reply, moved.movedModel(facts, catalogue));
  },
  frozen:
    import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'on'
      ? () => import('./source.js').then((m) => m.problemAnalysisFromKey())
      : undefined,
};
