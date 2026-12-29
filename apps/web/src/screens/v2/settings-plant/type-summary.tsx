/* eslint-disable i18next/no-literal-string -- message keys and routes only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { MachineReply } from '@uptimo/shared/plant-settings';
import type { PmPlanReply } from '@uptimo/shared';
import type { MessageKey } from '@uptimo/shared/i18n';
import { http } from '../../../data/index.js';
import { criticalityMix } from './tree-model.js';

/** The full PM plans of one machine type: the type's own and its machines' own (`?type=`, S85). */
const plansOfType = (type: string): Promise<{ items: PmPlanReply[] }> =>
  http(`/api/v1/settings/pm-plans?type=${encodeURIComponent(type)}`);

function usePlans(type: string) {
  return useQuery({ queryKey: ['pm-plans', 'type', type], queryFn: () => plansOfType(type) });
}

function FullPm({ type, machines }: { type: string; machines: MachineReply[] }) {
  const { t } = useTranslation();
  const plans = usePlans(type);
  if (!plans.data) return <td colSpan={2}>{t('machineTree.summary.loading')}</td>;
  const ofType = plans.data.items.find((p) => p.machineId === null);
  const ids = new Set(machines.map((m) => m.id));
  const own = new Set(
    plans.data.items.filter((p) => p.machineId && ids.has(p.machineId)).map((p) => p.machineId),
  );
  const minutes = ofType?.standardMinutes;
  return (
    <>
      <td>
        {ofType?.intervalDays
          ? minutes
            ? t('machineTree.summary.everyMinutes', { days: ofType.intervalDays, minutes })
            : t('machineTree.summary.every', { days: ofType.intervalDays })
          : t('machineTree.summary.noPlan')}
      </td>
      <td>
        {own.size > 0
          ? t('machineTree.summary.ownPlan', { count: own.size })
          : t('machineTree.summary.none')}
      </td>
    </>
  );
}

/** Criticality and production are changed on the machines themselves: tick them below, then the list's buttons. */
function ByTick() {
  const { t } = useTranslation();
  return <td className="v2-mtree-bytick">{t('machineTree.summary.byTick')}</td>;
}

function ChangeLink({ to }: { to: string }) {
  const { t } = useTranslation();
  return (
    <Link to={to} className="v2-link">
      {t('machineTree.summary.change')}
    </Link>
  );
}

const PM_TYPES = '/settings/pm-types';
const REGISTERS = '/settings/registers';

/** A setting kept on its own page: its name and a link there. */
function LinkRow({ labelKey, to }: { labelKey: MessageKey; to: string }) {
  const { t } = useTranslation();
  return (
    <tr>
      <th scope="row">{t(labelKey)}</th>
      <td colSpan={2} />
      <td>
        <ChangeLink to={to} />
      </td>
    </tr>
  );
}

/**
 * What is set on a machine type, beside the machines that differ (S85): the full PM plan, criticality and production.
 * PM types and services keep their own pages; the box links there.
 */
export function TypeSummary({ type, machines }: { type: string; machines: MachineReply[] }) {
  const { t } = useTranslation();
  const crit = criticalityMix(machines);
  const out = machines.filter((m) => m.excludedFromProduction).length;
  return (
    // Closed at first, so the type's machines are the first thing on the step (coordinator, 29 Dec).
    <details className="v2-mtree-summary">
      <summary>{t('machineSteps.typeSettings')}</summary>
      <table aria-label={t('machineTree.summary.title', { type, count: machines.length })}>
        <thead>
          <tr>
            <th scope="col">{t('machineTree.summary.set')}</th>
            <th scope="col">{t('machineTree.summary.value')}</th>
            <th scope="col">{t('machineTree.summary.differ')}</th>
            <th scope="col">
              <span className="v2-sr">{t('machineTree.summary.change')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{t('machineTree.summary.fullPm')}</th>
            <FullPm type={type} machines={machines} />
            <td>
              <ChangeLink to="/settings/pm-plans" />
            </td>
          </tr>
          <tr>
            <th scope="row">{t('machineTree.summary.criticality')}</th>
            <td>{t('machineTree.summary.mostly', { value: crit.mostly })}</td>
            <td>
              {crit.differ > 0
                ? t('machineTree.summary.setTo', {
                    count: crit.differ,
                    values: crit.others.join(', '),
                  })
                : t('machineTree.summary.none')}
            </td>
            <ByTick />
          </tr>
          <tr>
            <th scope="row">{t('machineTree.summary.production')}</th>
            <td>{t('machineTree.summary.counted')}</td>
            <td>
              {out > 0
                ? t('machineTree.summary.leftOut', { count: out })
                : t('machineTree.summary.none')}
            </td>
            <ByTick />
          </tr>
          <LinkRow labelKey={'machineTree.summary.pmTypes'} to={PM_TYPES} />
          <LinkRow labelKey={'machineTree.summary.services'} to={REGISTERS} />
        </tbody>
      </table>
    </details>
  );
}
