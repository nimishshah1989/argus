import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import i18n from 'i18next';
import { useTranslation } from 'react-i18next';
import type { FiguresReply } from '@uptimo/shared/analytics';
import type { Sheet } from '@uptimo/shared/xlsx';
import { analyticsFiguresQuery } from '../../../api.js';
import { SavedCopyNotice, ScreenStates, type Loaded } from '../../../ui/v2/screen-states.js';
import { useScreenModel } from '../data.js';
import { AddBreakdownAction } from '../breakdown-add/AddLink.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useKept } from '../kept.js';
import { useKeptState } from '../../../ui/v2/kept-place.js';
import { LiveFrame, type LiveEntry } from '../live-frame.js';
import { useRefreshOnFigures } from '../refresh.js';
import { everyMatchOf, logOf } from './live.js';
import { pulseOf, type LogPulse } from './pulse.js';
import { EMPTY_QUERY, type LogModel, type LogQuery } from './model.js';
import { logSheets } from './sweep.js';
import { BreakdownLogView } from './View.js';
import { useLogDoc } from './doc.js';

export const BREAKDOWN_LOG_ENTRY: LiveEntry = {
  group: 'breakdowns',
  section: 'problems',
  screen: 'breakdown-log',
};

/**
 * The Breakdown Log at `/analytics/breakdowns`, on the engine's figures the way v1 read them: every search, sort, filter
 * and page asks the seam for one page, the page on screen stays while the next comes, and the figures are read again
 * every 30 seconds as v1's were. The export writes the whole narrowed log from the same reply.
 */
const firstPage = (q: LogQuery): LogQuery => ({ ...q, page: 1 });

export function BreakdownLogPage() {
  const client = useQueryClient();
  // Back to the log finds its search, filters and sort again, from the first page (Bhaven's review row 40).
  const [query, setQuery] = useKeptState<LogQuery>(EMPTY_QUERY, 'breakdown-log', firstPage);
  const loaded = useScreenModel('breakdown-log', query);
  useRefreshOnFigures(loaded.retry);
  const model = useKept(loaded);
  const reply = client.getQueryData<FiguresReply>(analyticsFiguresQuery.queryKey);
  const doc = useLogDoc();
  // The sheet is named by the document's title, as the old export's "Breakdown History" sheet (row 51).
  const sheets = useMemo(
    () =>
      reply && model
        ? logSheets(everyMatchOf(reply, query, i18n.t.bind(i18n)), model.words).map((s) => ({
            ...s,
            name: doc.title,
          }))
        : [],
    [reply, query, model, doc.title],
  );
  // The pulse is the whole log's, so it is read once per figures reply, not once per page asked.
  // One category's log at a time (Bhaven's review row 57): the cards and chart follow the category chosen.
  const group = query.group;
  const pulse = useMemo(
    () => (reply ? pulseOf(logOf(reply, { group }, i18n.t.bind(i18n))) : null),
    [reply, group],
  );
  return (
    <BreakdownLogFrame
      loaded={loaded}
      model={model}
      onQuery={setQuery}
      sheets={sheets}
      pulse={pulse}
      doc={doc}
    />
  );
}

/** What the page draws for where its load stands: the log, or the state in the shell under the screen's title. */
export function BreakdownLogFrame({
  loaded,
  model,
  onQuery,
  sheets,
  pulse,
  doc,
}: {
  loaded: Loaded<LogModel>;
  model: LogModel | undefined;
  onQuery: (query: LogQuery) => void;
  sheets: Sheet[];
  pulse?: LogPulse | null;
  /** The document bar and number (row 51); absent in the gallery. */
  doc?: { bar: React.ReactNode; formNo: string };
}) {
  const { t } = useTranslation();
  // A refresh that failed after a good load leaves the last answer on screen, and says so.
  const stale = loaded.state === 'error' || loaded.state === 'offline';
  const title = t('analytics.screen.breakdown-log');
  return (
    <LiveFrame
      notice={model && stale ? <SavedCopyNotice text={t('v2a.saved')} /> : null}
      entry={BREAKDOWN_LOG_ENTRY}
    >
      {(nav) =>
        model ? (
          <BreakdownLogView
            model={model}
            loading={loaded.state === 'loading'}
            nav={nav}
            title={title}
            onQuery={onQuery}
            sheets={sheets}
            pulse={pulse}
            doc={doc}
          />
        ) : (
          <EntityShell nav={nav} title={title}>
            {/* The document head stands on an empty log too (row 51). */}
            {doc?.bar}
            {/* An empty log is where a hand entry is most wanted (Bhaven's review row 58). */}
            {loaded.state === 'empty' ? <AddBreakdownAction /> : null}
            <ScreenStates loaded={loaded} emptyText={t('analytics.log.empty')}>
              {() => null}
            </ScreenStates>
          </EntityShell>
        )
      }
    </LiveFrame>
  );
}
