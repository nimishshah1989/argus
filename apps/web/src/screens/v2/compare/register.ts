import i18n from 'i18next';
import type { ScreenEntry } from '../data.js';
import type { CompareModel, CompareParams } from './model.js';

declare module '../data.js' {
  interface Screens {
    compare: { params: CompareParams; model: CompareModel };
  }
}

/** The app reads the pair from the server (ticket 588, ADR 0021); the gallery keeps the approved fixture as its frozen answer. */
export const screen: ScreenEntry<'compare'> = {
  key: 'compare',
  provider: async (pair, { client }) => {
    const [{ read }, { codeLabels, compareQuery, liveCompare }, { getConfig }] = await Promise.all([
      import('../figures/live.js'),
      import('./live.js'),
      import('../../../api.js'),
    ]);
    const query = compareQuery(pair);
    // The cause codes' full names come from the plant's lists; a failed read leaves bare codes, never no page.
    const [reply, config] = await Promise.all([
      read(client, query),
      (client?.fetchQuery({ queryKey: ['config'], queryFn: getConfig }) ?? getConfig()).catch(
        () => null,
      ),
    ]);
    // A stale answer (ADR 0271) is not kept as fresh: the page's next read asks the server again.
    if (reply.stale)
      await client?.invalidateQueries({ queryKey: query.queryKey, refetchType: 'none' });
    return liveCompare(reply, i18n.t.bind(i18n), config ? codeLabels(config.lists) : {});
  },
  frozen:
    import.meta.env.DEV || import.meta.env.VITE_GALLERY === 'on'
      ? (pair) => import('./fixture.js').then((m) => m.compareFixture(pair))
      : undefined,
};
