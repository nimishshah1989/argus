import type { TFunction } from 'i18next';
import type { ProblemAnalysisWords } from './model.js';

/** Every word Problem Analysis prints beyond the engine's own text, from the catalogue in the reader's language. */
export function problemAnalysisWords(t: TFunction): ProblemAnalysisWords {
  return {
    why: t('v2p.why'),
    all: t('v2p.all'),
    accept: t('analytics.problems.accept'),
    remove: t('v2p.pa.remove'),
    editorTitle: t('analytics.problems.editorTitle'),
    context: t('v2p.pa.context'),
    whatIf: t('v2p.pa.whatIf'),
    rest: t('v2p.pa.rest'),
    charts: {
      bar: { sub: t('v2p.pa.barSub'), aria: t('v2p.pa.barAria') },
      scatter: { sub: t('v2p.pa.scatterSub'), aria: t('v2p.pa.scatterAria') },
    },
    headline: t('v2p.pa.headline'),
    noFigures: t('v2p.pa.noFigures'),
    source: t('v2p.pa.source'),
    editorReadOnly: t('analytics.problems.editorReadOnly'),
    fix: {
      title: t('v2p.pa.fix.title'),
      sub: t('v2p.pa.fix.sub'),
      allNormal: t('v2p.pa.fix.allNormal'),
      tagPeers: t('v2p.pa.fix.tagPeers'),
      tagTrend: t('v2p.pa.fix.tagTrend'),
      size: t('v2p.pa.fix.size'),
      sizeSub: t('v2p.pa.fix.sizeSub'),
      whyPeers: t('v2p.pa.fix.whyPeers'),
      whyTrend: t('v2p.pa.fix.whyTrend'),
      whyRepeats: t('v2p.pa.fix.whyRepeats'),
      action: t('v2p.pa.fix.action'),
    },
    explore: {
      label: t('v2p.pa.explore.label'),
      hours: t('v2p.pa.explore.hours'),
      count: t('v2p.pa.explore.count'),
      quadrant: t('v2p.pa.explore.quadrant'),
      countTitle: t('v2p.pa.explore.countTitle'),
      countSub: t('v2p.pa.explore.countSub'),
      countAria: t('v2p.pa.explore.countAria'),
    },
    allNumbers: t('v2p.pa.allNumbers'),
    notFirst: t('v2p.pa.notFirst'),
    moved: t('v2p.pa.moved'),
    movedLink: t('v2p.pa.movedLink'),
    table: {
      title: '',
      search: t('v2p.pa.search'),
      showing: t('v2p.showing'),
      noResults: t('v2p.noResults'),
      open: t('v2p.open'),
    },
  };
}
