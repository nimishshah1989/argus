import type { TFunction } from 'i18next';
import type { TableWords } from '../../../ui/v2/data-table.js';
import type { PrintedTable } from '../../../ui/v2/domain/printed-table.js';
import type { FiguresPart } from '../printed-page/printed.js';
import { problemAnalysisModel } from './adapter.js';
import type { ProblemAnalysisModel } from './model.js';

/**
 * Problem Analysis's cleaning tables as the Data checklist prints them (ADR 0072 decision 7): the entries the system
 * could not place, the words not yet recognised and the problem-group keyword list, exactly as Problem Analysis built
 * them (same adapter, same columns, same read-only note), with the words their tables need.
 */
export type ProblemCleanup = {
  unplaced: PrintedTable | null;
  unrecognised: PrintedTable | null;
  editor: PrintedTable | null;
  words: { title: string; sub: string; editorReadOnly: string; table: TableWords };
};

/** The cleaning tables of a Problem Analysis model; null when the engine printed none of the three. */
export function cleanupOf(model: ProblemAnalysisModel, t: TFunction): ProblemCleanup | null {
  const { unplaced, unrecognised, editor, words } = model;
  if (!unplaced && !unrecognised && !editor) return null;
  return {
    unplaced,
    unrecognised,
    editor,
    words: {
      title: t('v2p.pa.cleanup.title'),
      sub: t('v2p.pa.cleanup.sub'),
      editorReadOnly: words.editorReadOnly,
      table: words.table,
    },
  };
}

/** The cleaning tables from the figures reply (the `a10-problems` page); null while it is not computed. */
export function cleanupFromReply(reply: FiguresPart, t: TFunction): ProblemCleanup | null {
  const model = problemAnalysisModel(reply, t);
  return model ? cleanupOf(model, t) : null;
}
