import i18n from 'i18next';
import type { ScreenEntry } from '../data.js';
import type { DataChecklistModel } from './model.js';

declare module '../data.js' {
  interface Screens {
    'data-checklist': { params: Record<string, never>; model: DataChecklistModel };
  }
}

/**
 * The app runs the live checklist (DC-2, ADR 0019): `liveChecklist(await liveReply(client), i18n.t.bind(i18n))`, both
 * loaded with `import()` as `breakdown-log/register.ts` does, plus Problem Analysis's cleaning tables from the same reply
 * (ADR 0072 decision 7). The gallery keeps the approved fixture as its frozen answer.
 */
export const screen: ScreenEntry<'data-checklist'> = {
  key: 'data-checklist',
  provider: async (_query, { client }) => {
    const [{ liveReply }, { liveChecklist }, { cleanupFromReply }] = await Promise.all([
      import('../figures/live.js'),
      import('./live.js'),
      import('../problem-analysis/cleanup.js'),
    ]);
    // The checklist, and Problem Analysis's cleaning tables (ADR 0072 decision 7), are both heavy figures (ADR 0262).
    const reply = await liveReply(client, ['data-checklist', 'a10-problems']);
    const t = i18n.t.bind(i18n);
    const model = liveChecklist(reply, t);
    const cleanup = cleanupFromReply(reply, t);
    return cleanup ? { ...model, cleanup } : model;
  },
  frozen:
    import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'on'
      ? () => import('./fixture.js').then((m) => m.dataChecklistFixture)
      : undefined,
};
