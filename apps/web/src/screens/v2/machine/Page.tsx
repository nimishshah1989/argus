import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getMe } from '../../../api.js';
import { ScreenStates } from '../../../ui/v2/screen-states.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { useScreenModel } from '../data.js';
import { EntityShell } from '../entity/EntityShell.js';
import { useKept } from '../kept.js';
import { useRefreshOnFigures } from '../refresh.js';
import { recordsChanges } from './RecordChange.js';
import { MachineView } from './View.js';
import { WorkChat } from '../chat/WorkChat.js';
import { MachinePmPlan, MachineRecords } from './UpkeepRecords.js';
import { MachineDocuments } from '../machine-files/Documents.js';

const MACHINE_CHAT = 'machine' as const;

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
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  if (model)
    return (
      <MachineView
        model={model}
        nav={nav}
        title={model.machine.code}
        canRecordChange={recordsChanges(me.data?.user)}
        chat={<WorkChat kind={MACHINE_CHAT} workId={model.machine.id} />}
        records={(onDrawer) => (
          <>
            <MachinePmPlan
              machineId={model.machine.id}
              code={model.machine.code}
              category={model.machine.type}
              onDrawer={onDrawer}
            />
            <MachineRecords machineId={model.machine.id} code={model.machine.code} />
            <MachineDocuments machineId={model.machine.id} />
          </>
        )}
      />
    );
  return (
    <EntityShell nav={nav} title={t('analytics.machine.title')}>
      <ScreenStates loaded={loaded} emptyText={t('analytics.machine.noRecord')}>
        {() => null}
      </ScreenStates>
    </EntityShell>
  );
}
