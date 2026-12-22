/* eslint-disable i18next/no-literal-string -- screen ids and a catalogue key only; every visible word goes through t() */
import { useRef } from 'react';
import { useScreenModel, type ScreenModel } from '../data.js';
import { ModelFrame } from '../live-frame.js';
import { useRefresh } from './refresh.js';
import { useTodayReads } from './today-reads.js';
import { DashboardView } from './View.js';

/**
 * Today (titled as its menu entry) reads again every 30 seconds, as v1's Today did: the machines down and the Action Center count must not
 * go stale. It keeps the last good model while a refresh loads or fails (`modelToShow`).
 */
export function DashboardPage() {
  const loaded = useScreenModel('dashboard', {});
  useRefresh(loaded.retry);
  const reads = useTodayReads();
  const last = useRef<ScreenModel<'dashboard'>>(undefined);
  if (loaded.state === 'ready' && loaded.model) last.current = loaded.model;
  return (
    <ModelFrame<'dashboard'>
      entry={{ group: 'today', section: 'today', screen: 'dashboard' }}
      title="ashell.section.today"
      draw={(model, shell) => <DashboardView model={model} {...shell} reads={reads} />}
      loaded={loaded}
      lastGood={last.current}
    />
  );
}
