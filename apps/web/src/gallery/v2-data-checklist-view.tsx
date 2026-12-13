import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { DataChecklistView } from '../screens/v2/data-checklist/View.js';
import { useScreenModel } from '../screens/v2/data.js';
import { EntityShell } from '../screens/v2/entity/EntityShell.js';
import { useNav } from '../screens/v2/nav.js';
import type { ProblemCleanup } from '../screens/v2/problem-analysis/cleanup.js';
import { ScreenStates } from '../ui/v2/screen-states.js';
import { previewProvider, toggled } from './v2-preview.js';

/**
 * The cleaning tables ADR 0072 decision 7 moved here, from the frozen 11 November Problem Analysis answer. The approved
 * fixture stays as it is (its tests pin it); the gallery adds the tables beside it, as the live provider does.
 */
function useGalleryCleanup(): ProblemCleanup | null {
  const { t } = useTranslation();
  const [cleanup, setCleanup] = useState<ProblemCleanup | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([
      import('../screens/v2/problem-analysis/source.js'),
      import('../screens/v2/problem-analysis/cleanup.js'),
    ])
      .then(async ([source, { cleanupOf }]) => {
        const model = await source.problemAnalysisFromKey();
        if (live) setCleanup(model ? cleanupOf(model, t) : null);
      })
      .catch(() => {
        if (live) setCleanup(null);
      });
    return () => {
      live = false;
    };
  }, [t]);
  return cleanup;
}

/**
 * The v2 Data Checklist as a screen will run it: the model through the shared seam (`useScreenModel`), the load
 * states from the kit inside the same shell, and this view standing in for the server on which fixes are sent.
 */
export default function V2DataChecklistView() {
  const [params] = useSearchParams();
  const state = params.get('state');
  const provider = useMemo(() => previewProvider<'data-checklist'>(state), [state]);
  const loaded = useScreenModel('data-checklist', {}, provider);
  const nav = useNav('today');
  const { t } = useTranslation();
  const title = t('analytics.screen.data-checklist');
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  const cleanup = useGalleryCleanup();
  if (loaded.state !== 'ready' || !loaded.model)
    return (
      <EntityShell nav={nav} title={title}>
        <ScreenStates loaded={loaded}>{() => null}</ScreenStates>
      </EntityShell>
    );
  const model = loaded.model;
  return (
    <DataChecklistView
      model={{
        ...model,
        ...(cleanup ? { cleanup } : {}),
        groups: model.groups.map((g) => ({
          ...g,
          checks: g.checks.map((c) => ({ ...c, done: sent.has(c.id) })),
        })),
      }}
      nav={nav}
      title={title}
      onFix={(id) => setSent((was) => toggled(was, id, true))}
      onUndo={(id) => setSent((was) => toggled(was, id, false))}
    />
  );
}
