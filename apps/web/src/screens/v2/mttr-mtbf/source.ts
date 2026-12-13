import i18n from 'i18next';
import a1 from '../../../../../../fixtures/answer-key/a1-bd-pm.json' with { type: 'json' };
import a2 from '../../../../../../fixtures/answer-key/a2-category-cell.json' with { type: 'json' };
import a3 from '../../../../../../fixtures/answer-key/a3-mttr-mtbf.json' with { type: 'json' };
import { keyReply } from '../printed-page/key-reply.js';
import type { FiguresPart } from '../printed-page/printed.js';
import { explorerModel } from './explorer.js';

/**
 * The gallery's Breakdown explorer: the three frozen answers the merged pages have (a3, a1, a2) as one reply. The
 * shift-calendar figures have no frozen answer, so the gallery's shift group shows only what those pages hold.
 */
export function explorerFromKey() {
  const reply: FiguresPart = {
    asOf: a3.asOf,
    figures: [
      ...keyReply('a3-mttr-mtbf', 40, a3).figures,
      ...keyReply('a1-bd-pm', 40, a1).figures,
      ...keyReply('a2-category-cell', 40, a2).figures,
    ],
  };
  return Promise.resolve(explorerModel(reply, i18n.t.bind(i18n)));
}
