import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getConfig } from '../../../api.js';
import { defineResource } from '../../../data/index.js';
import type { CrudRow, CrudSpec } from '../../../patterns/crud-spec.js';
import { CrudPage } from '../../../ui/v2/crud-page.js';
import { Takeaway, type TakeawayData } from '../../../ui/v2/takeaway.js';
import { UploadPanel } from '../setup/Upload.js';

const PM_PLANS_STEP = 'pm-plans' as const;
import { ladderSpec } from './ladder-spec.js';
import { ladderSteps, pmTakeaway, rosterGaps } from './model.js';
import { useMayKeepServices, useRemind, useServiceTypes } from '../services/api.js';
import { ServicesBoard } from '../services/Board.js';
import { servicesLead } from '../services/model.js';
import type { SetupTemplateStep } from '@uptimo/shared/setup';
import { pmPlansSpec, type PmPlanDate } from './pm-plans-spec.js';
import { registersSpec } from './registers-spec.js';
import { RosterScreen, rosterSpec, todayIn } from './roster-spec.js';

/** A spec's rows, from the cache the kit `CrudPage` fills under the same key. */
function useRows<Row extends CrudRow>(spec: CrudSpec<Row>): Row[] {
  const list = defineResource<unknown, Row>(spec).useList();
  return list.data?.pages.flatMap((p) => p.items) ?? [];
}

/** A lookup list a takeaway names rows from, read under the key the page's own lookup uses. */
function useLookup<T>(spec: CrudSpec<never>, name: string): T[] {
  const source = spec.lookups![name]!;
  const q = useQuery({
    queryKey: [source.key, 'lookup'],
    queryFn: async () => (await defineResource<unknown, T>(source).list()).items,
  });
  return q.data ?? [];
}

/** The plant's own day once the config is in; takeaways wait for it. */
function useToday(): string | null {
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  return config.data ? todayIn(config.data.timeZone) : null;
}

/** "Sun 29 Nov" for a plant day, written the way every other date in the app is. */
function dayLabel(day: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })
      .formatToParts(new Date(`${day}T00:00:00Z`))
      .map((part) => [part.type, part.value]),
  );
  return `${p.weekday} ${p.day} ${p.month}`;
}

function Page({ lead, children }: { lead: TakeawayData | null; children: ReactNode }) {
  return (
    <>
      {lead ? <Takeaway data={lead} /> : null}
      {children}
    </>
  );
}

export function PmPlansView() {
  const { t } = useTranslation();
  const today = useToday();
  const plans = useRows(pmPlansSpec);
  const dates = useLookup<PmPlanDate>(pmPlansSpec as never, 'pmDates');
  const lead = today ? pmTakeaway(plans, today, dates) : null;
  const data: TakeawayData | null =
    lead && lead.worst
      ? {
          text: t('pm.plans.takeaway.overdue', {
            count: lead.overdue,
            total: lead.total,
            days: lead.worst.daysLate,
          }),
          tone: 'loss',
          tag: t('status.pm.overdue'),
        }
      : lead?.next
        ? {
            text: t('pm.plans.takeaway.next', { date: lead.next.dueOn }),
            tone: 'neutral',
            tag: t('pm.menu.plans'),
          }
        : null;
  return (
    <Page lead={data}>
      <CrudPage
        spec={pmPlansSpec}
        tools={(add) => <UploadPanel step={PM_PLANS_STEP} add={add} />}
      />
    </Page>
  );
}

/** The company setup template the Services page loads lines with (one upload path, ADR 0135). */
const SERVICES_STEP: SetupTemplateStep = 'services';
const SERVICE_TYPES_STEP: SetupTemplateStep = 'service-types';

/**
 * Settings > Services (S82, ADR 0343; was Asset register): the three kinds with the company's types and reminders,
 * the services template and upload, then every line on every machine in the generated list.
 */
export function RegistersView() {
  const { t } = useTranslation();
  const today = useToday();
  const keep = useMayKeepServices();
  const rows = useRows(registersSpec);
  const types = useServiceTypes(keep.may);
  const remind = useRemind(keep.may);
  const lead = today ? servicesLead(rows, today) : null;
  const data: TakeawayData | null = lead
    ? {
        text: t('services.lead', {
          lines: lead.lines,
          machines: lead.machines,
          soon: lead.soon,
          late: lead.late,
        }),
        tone: lead.late > 0 ? 'loss' : lead.soon > 0 ? 'risk' : 'neutral',
        tag: t('services.title'),
      }
    : null;
  return (
    <Page lead={data}>
      <div className="v2-stack v2-gap-12">
        <h2 className="v2-h2">{t('services.title')}</h2>
        <p className="v2-crud-hint">{t('services.intro')}</p>
        {types.data && remind.data ? (
          <ServicesBoard types={types.data} lines={rows} remind={remind.data} />
        ) : null}
        <div className="v2-upload-pair">
          <UploadPanel step={SERVICE_TYPES_STEP} named />
          <UploadPanel step={SERVICES_STEP} named />
        </div>
        <CrudPage spec={registersSpec} />
      </div>
    </Page>
  );
}

export function RosterView() {
  const { t } = useTranslation();
  const today = useToday();
  const entries = useRows(rosterSpec);
  const shifts = useLookup<{ id: string; name: string; active: boolean }>(
    rosterSpec as never,
    'shifts',
  );
  const found = today ? rosterGaps(entries, shifts as never, today) : null;
  const first = found?.gaps[0];
  const data: TakeawayData | null =
    found && found.slots > 0
      ? first
        ? {
            text: t('plant.roster.takeaway', {
              count: found.gaps.length,
              shift: shifts.find((s) => s.id === first.shiftId)?.name ?? '',
              day: dayLabel(first.date),
            }),
            tone: 'risk',
            tag: t('v2dc.status.gap'),
          }
        : { text: t('plant.roster.takeaway.full'), tone: 'gain', tag: t('plant.roster.title') }
      : null;
  return (
    <Page lead={data}>
      <RosterScreen />
    </Page>
  );
}

const LADDER_STEP = 'escalation-ladder' as const;

export function LadderView() {
  const { t } = useTranslation();
  const steps = ladderSteps(useRows(ladderSpec));
  const data: TakeawayData | null = steps.length
    ? {
        text: t('plant.ladder.takeaway', {
          steps: steps
            .map((s) =>
              t('plant.ladder.takeaway.step', { level: s.level, minutes: s.delayMinutes }),
            )
            .join(', '),
        }),
        tone: 'neutral',
        tag: t('plant.ladder.title'),
      }
    : null;
  return (
    <Page lead={data}>
      <CrudPage spec={ladderSpec} tools={(add) => <UploadPanel step={LADDER_STEP} add={add} />} />
    </Page>
  );
}
