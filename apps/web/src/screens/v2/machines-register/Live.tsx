import type { NavItem } from '../../../ui/v2/shell.js';
import { DocHead, useDocHead } from '../doc-head/DocHead.js';
import { LiveInsights } from '../insights/Insights.js';
import { useTranslation } from 'react-i18next';
import { useAddMachine } from './AddMachine.js';
import { LiveContracts } from './Contracts.js';
import { LiveFactoryMap } from './FactoryMap.js';
import { useSplitDrill } from './SplitDrill.js';
import { SplitOpen } from './split-open.js';
import type { RegistersModel } from './model.js';
import { MachinesExcel, RegistersView, machinesHead } from './View.js';

const REGISTER = 'machines';
const INSIGHTS = 'register';

/** The live register: the plant's document number and title (row 24) read and edited here, the view drawn pure. */
export function LiveRegisters({
  model,
  shell,
}: {
  model: RegistersModel;
  shell: { nav: NavItem[]; title: string };
}) {
  const { t } = useTranslation();
  const fallback = machinesHead(model);
  const head = useDocHead(REGISTER, fallback);
  const add = useAddMachine();
  const drill = useSplitDrill(head.formNo);
  return (
    <SplitOpen.Provider value={drill.open}>
      <RegistersView
        model={model}
        insights={<LiveInsights page={INSIGHTS} />}
        doc={{
          head,
          bar: (
            <DocHead register={REGISTER} fallback={fallback}>
              {add.button}
              <MachinesExcel />
            </DocHead>
          ),
        }}
        drawer={add.drawer ?? drill.drawer}
        map={(docNo) => <LiveFactoryMap docNo={docNo} />}
        services={{ label: t('services.expiry.tab'), view: <LiveContracts /> }}
        {...shell}
      />
    </SplitOpen.Provider>
  );
}
