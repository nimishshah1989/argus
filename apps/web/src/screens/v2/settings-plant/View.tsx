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
import { useLocation, useNavigate } from 'react-router-dom';
import { Takeaway, type TakeawayData } from '../../../ui/v2/takeaway.js';
import { ADD_MACHINE_HREF } from '../machines-register/AddMachine.js';
import { MachinePhotosView, PHOTOS_PARAM } from '../machine-photos/View.js';
import { analyticsProfileSpec } from '../settings-lists/analytics-profile-spec.js';
import { groupsSpec, machinesSpec, segmentsSpec, shiftsSpec } from './plant-specs.js';
import {
  AreaCards,
  inTicks,
  matchesMachine,
  StepFoot,
  StepPath,
  StepSearch,
  TypeCards,
  useSteps,
  type Steps,
} from './machine-steps.js';
import { TypeSummary } from './type-summary.js';
import { inPick, NONE, treeOf, type AreaNode } from './tree-model.js';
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

/** Which machines the table shows on this step; null while the step is still a set of cards. */
function scopeOf(steps: Steps, tree: AreaNode[]): ((m: MachineReply) => boolean) | null {
  if (steps.q) return (m) => matchesMachine(steps.q, m);
  if (steps.all) return steps.ticks.length > 0 ? (m) => inTicks(steps.ticks, m) : () => true;
  // A step with one choice is skipped: one area opens its types, one type opens its machines.
  const area = steps.pick.area ?? (tree.length === 1 ? tree[0]!.area : undefined);
  if (area === undefined) return null;
  const node = tree.find((n) => n.area === area);
  const type = steps.pick.type ?? (node?.types.length === 1 ? node.types[0]!.type : undefined);
  if (type === undefined) return null;
  return (m) => inPick({ area, type }, m);
}

/**
 * Settings > Machines step by step (S85, changed 29 Dec 2026 at Nimish's ask): areas, then types, then one type's
 * machines in the full-width table. One search on every step finds a machine by code or type.
 */
export function MachinesView() {
  const photos = new URLSearchParams(useLocation().search).get(PHOTOS_PARAM);
  return photos ? <MachinePhotosView target={photos} /> : <MachineSteps />;
}

function MachineSteps() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const machines = useRows<MachineReply>(machinesSpec);
  const segments = useRows<SegmentReply>(segmentsSpec as never);
  const [steps, go] = useSteps();
  const tree = useMemo(() => treeOf(machines, segments), [machines, segments]);
  const scope = scopeOf(steps, tree);
  const ticked = machines.filter((m) => m.active && inTicks(steps.ticks, m)).length;
  // Add machine and Upload from Excel sit beside the one search on every step; the upload part opens under the row.
  const head = (
    <div className="v2-msteps-head">
      <StepPath tree={tree} steps={steps} />
      <StepSearch steps={steps} go={go} />
      <UploadPanel
        step="machines"
        add={{ label: t('plant.machines.add'), open: () => navigate(ADD_MACHINE_HREF) }}
      />
    </div>
  );
  if (!scope) {
    const area = steps.pick.area ?? (tree.length === 1 ? tree[0]!.area : undefined);
    const node = tree.find((n) => n.area === area);
    return (
      <div className="v2-msteps">
        {head}
        {node ? (
          <TypeCards node={node} machines={machines} steps={steps} go={go} />
        ) : (
          <AreaCards tree={tree} machines={machines} steps={steps} go={go} />
        )}
        <StepFoot count={ticked} steps={steps} go={go} />
      </div>
    );
  }
  return <MachineTable machines={machines} scope={scope} steps={steps} head={head} t={t} />;
}

function MachineTable(p: {
  machines: MachineReply[];
  scope: (m: MachineReply) => boolean;
  steps: Steps;
  head: ReactNode;
  t: ReturnType<typeof useTranslation>['t'];
}) {
  const { machines, scope, steps, t } = p;
  const ticks = steps.ticks;
  const spec = useMemo(
    () => ({
      ...machinesSpec,
      // The step's own search, above, is the only one: it finds machines in every area, not only this step's.
      search: undefined,
      // Search results come straight under the box: the switch's note waits for the list itself.
      ...(steps.q ? { introKey: undefined } : {}),
      // The "not counted" chip only when it names a machine: never "0 machines not counted".
      flag: machines.some((m) => m.active && scope(m) && m.excludedFromProduction)
        ? machinesSpec.flag
        : undefined,
      scope,
      ...(machinesSpec.bulk && ticks.length > 0
        ? { bulk: { ...machinesSpec.bulk, ticked: (m: MachineReply) => inTicks(ticks, m) } }
        : {}),
    }),
    // A new address is a new step; the scope function changes with it.
    [steps.q, steps.all, steps.pick.area, steps.pick.type, ticks.join(','), machines],
  );
  const shown = machines.filter((m) => m.active && scope(m));
  // Search results come straight under the box: no takeaway line between them.
  const lead = steps.q ? null : machinesTakeaway(shown);
  const type = steps.pick.type;
  return (
    <div className="v2-msteps">
      {p.head}
      {type !== undefined && type !== NONE ? <TypeSummary type={type} machines={shown} /> : null}
      <Page
        key={`${steps.q}|${steps.all}|${steps.pick.area}|${type}|${ticks.join(',')}`}
        spec={spec}
        lead={
          lead && {
            text: t('plant.machines.takeaway', lead),
            tone: lead.unset > 0 ? 'risk' : 'neutral',
            tag: t('plant.machines.title'),
          }
        }
      />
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
