/* eslint-disable i18next/no-literal-string -- prop values and keys only; every visible word goes through t() */
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { SetupWorkbookResult, SetupWorkbookTab } from '@uptimo/shared/setup-workbook';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import {
  checkWorkbook,
  downloadCheckedCopy,
  downloadWorkbook,
  loadWorkbook,
} from './workbook-api.js';
import { firstProblems, rowsToLoad } from './progress-model.js';

/** What the workbook box is doing; a result stays until the next file is chosen. */
type State =
  | { phase: 'idle' }
  | { phase: 'busy' }
  | { phase: 'refused'; message: string }
  | { phase: 'checked' | 'loaded'; file: File; result: SetupWorkbookResult };

const messageOf = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

/** The download and load buttons of the whole-company workbook (S89, ADR 0360). */
export function WorkbookButtons({ onPick, busy }: { onPick: (file: File) => void; busy: boolean }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  return (
    <div className="v2-setup-book-actions">
      <Button primary onClick={() => void downloadWorkbook().then((ok) => setFailed(!ok))}>
        {t('setupBook.download')}
      </Button>
      <label className={tierClass('ghost')} aria-disabled={busy || undefined}>
        {t('setupBook.load')}
        <input
          className="v2-sr"
          type="file"
          accept=".xlsx"
          aria-label={t('setupBook.loadFor')}
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onPick(file);
          }}
        />
      </label>
      {failed ? <Notice tone="loss" title={t('setupBook.failed')} /> : null}
    </div>
  );
}

function TabRow({ tab }: { tab: SetupWorkbookTab }) {
  const { t } = useTranslation();
  const { shown, more } = firstProblems(tab.rows);
  const fix = tab.problem
    ? [t('setupBook.tabProblem', { problem: tab.problem })]
    : [
        ...shown.map((p) => t('setupBook.row', p)),
        ...(more ? [t('setupBook.more', { n: more })] : []),
      ];
  return (
    <tr>
      <th scope="row">{tab.tab}</th>
      <td className="v2-num">{tab.counts.new}</td>
      <td className="v2-num">{tab.counts.change}</td>
      <td className="v2-num">{tab.counts.same}</td>
      <td className={fix.length ? 'v2-setup-bad' : undefined}>
        {fix.length ? `${tab.problem ? '' : `${tab.counts.error} · `}${fix.join(' · ')}` : '0'}
      </td>
    </tr>
  );
}

/** A checked or loaded workbook: what each tab would do or did, and the rows to fix with the row number Excel shows. */
function Result(p: {
  state: Extract<State, { phase: 'checked' | 'loaded' }>;
  busy: boolean;
  onLoad: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { file, result } = p.state;
  const toLoad = rowsToLoad(result.tabs);
  const errors = result.tabs.reduce((sum, tab) => sum + tab.counts.error, 0);
  const checked = p.state.phase === 'checked';
  return (
    <section className="v2-card v2-pad v2-setup-book" aria-label={file.name}>
      <p>
        <b>{t(checked ? 'setupBook.checked' : 'setupBook.loaded', { file: file.name })}</b>
      </p>
      <table className="v2-table">
        <thead>
          <tr>
            <th scope="col">{t('setupBook.col.tab')}</th>
            <th scope="col" className="v2-num-head">
              {t('setupBook.col.new')}
            </th>
            <th scope="col" className="v2-num-head">
              {t('setupBook.col.change')}
            </th>
            <th scope="col" className="v2-num-head">
              {t('setupBook.col.same')}
            </th>
            <th scope="col">{t('setupBook.col.fix')}</th>
          </tr>
        </thead>
        <tbody>
          {result.tabs.map((tab) => (
            <TabRow key={tab.step} tab={tab} />
          ))}
        </tbody>
      </table>
      <div className="v2-setup-actions">
        {checked && toLoad > 0 ? (
          <Button primary disabled={p.busy} onClick={p.onLoad}>
            {t('setupBook.loadRows', { count: toLoad })}
          </Button>
        ) : null}
        <Button onClick={() => void downloadCheckedCopy(file)}>{t('setupBook.copy')}</Button>
        {checked ? <Button onClick={p.onCancel}>{t('setupBook.cancel')}</Button> : null}
        {checked && errors > 0 && toLoad > 0 ? (
          <span className="v2-crud-hint">{t('setupBook.skipped', { count: errors })}</span>
        ) : null}
      </div>
      {checked && toLoad === 0 ? <Notice tone="neutral" title={t('setupBook.nothingNew')} /> : null}
      {!checked ? <Notice tone="plan" title={t('setupBook.done')} /> : null}
    </section>
  );
}

/** Choosing a workbook checks it; Load saves what the check showed and refreshes the progress. */
export function useWorkbook() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ phase: 'idle' });
  const run = async (file: File, apply: boolean) => {
    setState({ phase: 'busy' });
    try {
      const result = await (apply ? loadWorkbook(file) : checkWorkbook(file));
      setState({ phase: apply ? 'loaded' : 'checked', file, result });
      if (apply) await queryClient.invalidateQueries({ queryKey: ['setup'] });
    } catch (error) {
      setState({ phase: 'refused', message: messageOf(error, t('setupBook.failed')) });
    }
  };
  return {
    busy: state.phase === 'busy',
    pick: (file: File) => void run(file, false),
    view: (
      <>
        {state.phase === 'busy' ? <p className="v2-crud-hint">{t('setupBook.checking')}</p> : null}
        {state.phase === 'refused' ? <Notice tone="loss" title={state.message} /> : null}
        {state.phase === 'checked' || state.phase === 'loaded' ? (
          <Result
            state={state}
            busy={false}
            onLoad={() => void run(state.file, true)}
            onCancel={() => setState({ phase: 'idle' })}
          />
        ) : null}
      </>
    ),
  };
}
