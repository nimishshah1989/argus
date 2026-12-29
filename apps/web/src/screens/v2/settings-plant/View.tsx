/* eslint-disable i18next/no-literal-string -- query keys and typed unions only; every visible word goes through t() */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { GroupReply, MachineReply, ShiftReply } from '@uptimo/shared/plant-settings';
import type { SetupTemplateStep } from '@uptimo/shared/setup';
import { defineResource } from '../../../data/index.js';
import type { CrudRow, CrudSpec } from '../../../patterns/crud-spec.js';
import { CrudPage } from '../../../ui/v2/crud-page.js';
import { useNavigate } from 'react-router-dom';
import { Takeaway, type TakeawayData } from '../../../ui/v2/takeaway.js';
import { ADD_MACHINE_HREF } from '../machines-register/AddMachine.js';
import { analyticsProfileSpec } from '../settings-lists/analytics-profile-spec.js';
import { groupsSpec, machinesSpec, shiftsSpec } from './plant-specs.js';
import { groupsTakeaway, machinesTakeaway, shiftsTakeaway } from './model.js';
import { UploadPanel } from '../setup/Upload.js';

/** The rows of a list the page itself reads: the same cached query, whole (`nextCursor` is null). */
function useRows<Row extends CrudRow>(spec: CrudSpec<Row>): Row[] {
  const list = defineResource<unknown, Row>(spec).useList();
  return list.data?.pages.flatMap((p) => p.items) ?? [];
}

function Page<Row extends CrudRow>({
  spec,
  lead,
  action,
  step,
}: {
  spec: CrudSpec<Row>;
  lead: TakeawayData | null;
  action?: ReactNode;
  /** The setup template of this list: its Add sits on the upload panel (S83). */
  step?: SetupTemplateStep;
}) {
  const takeaway = lead ? <Takeaway data={lead} /> : null;
  return (
    <CrudPage
      spec={spec}
      tools={step ? (add) => <UploadPanel step={step} add={add} /> : undefined}
      lead={
        action ? (
          <div className="flex flex-col items-start gap-3">
            {takeaway}
            {action}
          </div>
        ) : (
          takeaway
        )
      }
    />
  );
}

export function MachinesView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const lead = machinesTakeaway(useRows<MachineReply>(machinesSpec));
  return (
    <Page
      spec={machinesSpec}
      action={
        // A button, as the old add sheet's was (the page's control order is pinned), that opens the register's form.
        <div className="self-stretch">
          <UploadPanel
            step="machines"
            add={{ label: t('plant.machines.add'), open: () => navigate(ADD_MACHINE_HREF) }}
          />
        </div>
      }
      lead={
        lead && {
          text: t('plant.machines.takeaway', lead),
          tone: lead.unset > 0 ? 'risk' : 'neutral',
          tag: t('plant.machines.title'),
        }
      }
    />
  );
}

export function GroupsView() {
  const { t } = useTranslation();
  const groups = useRows<GroupReply>(groupsSpec);
  const lead = groupsTakeaway(groups, useRows<MachineReply>(machinesSpec));
  const name = groups.find((g) => g.id === lead?.groupId)?.name ?? '';
  return (
    <Page
      spec={groupsSpec}
      step="groups"
      lead={
        lead && {
          text: t(lead.hidden ? 'plant.groups.takeawayHidden' : 'plant.groups.takeaway', {
            name,
            n: lead.n,
            total: lead.total,
          }),
          tone: lead.hidden ? 'risk' : 'neutral',
          tag: t('plant.groups.title'),
        }
      }
    />
  );
}

export function ShiftsView() {
  const { t } = useTranslation();
  const profile = useRows<{ id: string; active: boolean; prodHrsPerDay?: unknown }>(
    analyticsProfileSpec as never,
  )[0]?.prodHrsPerDay;
  const production = typeof profile === 'number' ? profile : null;
  const lead = shiftsTakeaway(useRows<ShiftReply>(shiftsSpec), production);
  return (
    <Page
      spec={shiftsSpec}
      step="shifts"
      lead={
        lead && {
          text: t(
            lead.productionHours === null ? 'plant.shifts.takeawayOnly' : 'plant.shifts.takeaway',
            {
              count: lead.count,
              hours: lead.totalHours,
              production: lead.productionHours,
            },
          ),
          tone: 'neutral',
          tag: t('plant.shifts.title'),
        }
      }
    />
  );
}
