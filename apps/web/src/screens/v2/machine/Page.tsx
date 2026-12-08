import { useTranslation } from 'react-i18next';
import { ScreenStates } from '../../../ui/v2/screen-states.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { useScreenModel } from '../data.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useKept } from '../kept.js';
import { useRefreshOnFigures } from '../refresh.js';
import { MachineView } from './View.js';

/**
 * The live Machine page for the route's machine: its engine figures, its open tickets and the plant's list. It loads
 * again whenever the figures refresh (a ticket raised on the floor shows here as on every other analytics page), and
 * keeps the last good page on screen while it does. The route keys it by machine, so another machine never shows this one.
 */
export function MachinePage({ id, nav }: { id: string; nav: NavItem[] }) {
  const { t } = useTranslation();
  const loaded = useScreenModel('machine', { id });
  useRefreshOnFigures(loaded.retry);
  const model = useKept(loaded);
  if (model) return <MachineView model={model} nav={nav} title={model.machine.code} />;
  return (
    <EntityShell nav={nav} title={t('analytics.machine.title')}>
      <ScreenStates loaded={loaded} emptyText={t('analytics.machine.noRecord')}>
        {() => null}
      </ScreenStates>
    </EntityShell>
  );
}
