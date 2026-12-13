import { PrintedDataTable, type PrintedTable } from '../../../ui/v2/domain/printed-table.js';
import { Panel } from '../../../ui/v2/panel.js';
import { useEntityParam } from '../entity/url.js';
import type { ProblemCleanup } from './cleanup.js';

/**
 * The three cleaning tables, as Problem Analysis has always printed them: the unplaced entries and the unrecognised
 * words as searchable, sortable tables (a machine is a chip, the chosen one highlighted from the URL), then the keyword
 * list in a panel with its read-only note. The Data checklist (ADR 0069 decision 7) and Problem Analysis's "All the
 * numbers" both draw them through this one component.
 */
export function CleanupTables({ cleanup }: { cleanup: ProblemCleanup }) {
  const { current } = useEntityParam();
  const selected = current?.kind === 'machine' ? current.id : undefined;
  const { words } = cleanup;
  const show = (table: PrintedTable | null) =>
    table ? <PrintedDataTable table={table} words={words.table} selected={selected} /> : null;
  return (
    <>
      {show(cleanup.unplaced)}
      {show(cleanup.unrecognised)}
      {cleanup.editor ? (
        <Panel title={cleanup.editor.title} sub={words.editorReadOnly} flush>
          <PrintedDataTable table={{ ...cleanup.editor, title: '' }} words={words.table} />
        </Panel>
      ) : null}
    </>
  );
}
