/* eslint-disable i18next/no-literal-string -- query keys and typed unions only; every visible word goes through t() */
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  GroupReply,
  MachineReply,
  SegmentReply,
  ShiftReply,
} from '@uptimo/shared/plant-settings';
import type { SetupTemplateStep } from '@uptimo/shared/setup';
import { defineResource } from '../../../data/index.js';
import type { CrudRow, CrudSpec } from '../../../patterns/crud-spec.js';
import { CrudPage } from '../../../ui/v2/crud-page.js';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Takeaway, type TakeawayData } from '../../../ui/v2/takeaway.js';
import { ADD_MACHINE_HREF } from '../machines-register/AddMachine.js';
import { analyticsProfileSpec } from '../settings-lists/analytics-profile-spec.js';
import { groupsSpec, machinesSpec, segmentsSpec, shiftsSpec } from './plant-specs.js';
import { MachineTree } from './machine-tree.js';
import { TypeSummary } from './type-summary.js';
import { inPick, NONE, treeOf, type TreePick } from './tree-model.js';
import './machine-tree.css';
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
  const { t } = useTranslation();
  const takeaway = lead ? <Takeaway data={lead} /> : null;
  // With its own buttons under the takeaway, the page's note goes right under the line it explains, above the buttons.
  const { introKey, ...bare } = spec;
  return (
    <CrudPage
      spec={action ? bare : spec}
      tools={step ? (add) => <UploadPanel step={step} add={add} /> : undefined}
      lead={
        action ? (
          <div className="flex flex-col items-start gap-3">
            {takeaway}
            {introKey ? <p className="v2-crud-hint">{t(introKey)}</p> : null}
            {action}
          </div>
        ) : (
          takeaway
        )
      }
    />
  );
}

/** The tree's pick, kept in the address so Back and a shared link keep it (`?area=&type=`). */
function usePick(): [TreePick, (pick: TreePick) => void] {
  const [params, setParams] = useSearchParams();
  const area = params.get('area') ?? undefined;
  const type = params.get('type') ?? undefined;
  const pick: TreePick = { ...(area ? { area } : {}), ...(area && type ? { type } : {}) };
  const set = (next: TreePick) =>
    setParams(
      (now) => {
        const out = new URLSearchParams(now);
        for (const [k, v] of [
          ['area', next.area],
          ['type', next.type],
        ] as const) {
          if (v === undefined) out.delete(k);
          else out.set(k, v);
        }
        return out;
      },
      { replace: true },
    );
  return [pick, set];
}

/** Settings > Machines as a tree (S85): areas and types on the left, the type's settings and its machines beside. */
export function MachinesView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const machines = useRows<MachineReply>(machinesSpec);
  const segments = useRows<SegmentReply>(segmentsSpec as never);
  const [pick, setPick] = usePick();
  const tree = useMemo(() => treeOf(machines, segments), [machines, segments]);
  const area = pick.area;
  const type = pick.type;
  const spec = useMemo(
    () =>
      area === undefined
        ? machinesSpec
        : {
            ...machinesSpec,
            scope: (m: MachineReply) => inPick({ area, ...(type ? { type } : {}) }, m),
          },
    [area, type],
  );
  const shown = machines.filter((m) => m.active && (spec.scope?.(m) ?? true));
  const lead = machinesTakeaway(shown);
  return (
    <div className="v2-mtree-layout">
      <MachineTree
        tree={tree}
        total={machines.filter((m) => m.active).length}
        pick={pick}
        onPick={setPick}
      />
      <div className="v2-mtree-main">
        {type !== undefined && type !== NONE ? <TypeSummary type={type} machines={shown} /> : null}
        <Page
          spec={spec}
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
      </div>
    </div>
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
