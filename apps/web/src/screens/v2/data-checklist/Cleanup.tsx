import { SectionHead } from '../../../ui/v2/section-head.js';
import type { ProblemCleanup } from '../problem-analysis/cleanup.js';
import { CleanupTables } from '../problem-analysis/CleanupTables.js';

/**
 * Problem Analysis's cleaning tables on the Data checklist (ADR 0069 decision 7): a heading saying where they came
 * from, then the tables exactly as Problem Analysis prints them.
 */
export function CleanupSections({ cleanup }: { cleanup: ProblemCleanup }) {
  return (
    <>
      <SectionHead title={cleanup.words.title} sub={cleanup.words.sub} />
      <CleanupTables cleanup={cleanup} />
    </>
  );
}
