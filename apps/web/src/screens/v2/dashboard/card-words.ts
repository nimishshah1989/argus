import type { IconName } from '../../../ui/v2/icons.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';

/** The fixed words, icons and links of the dashboard's cards, by figure key. */
/**
 * What kind of number each card holds, where its direction of good is KNOWN: availability is a gain, breakdown share,
 * downtime and breakdown count are losses. PM hours and no-downtime hours stay neutral (which way is good for them is
 * an open product question), and so does every count of machines.
 */
export const TONE: Record<string, NonNullable<KpiData['tone']>> = {
  'fleet-availability': 'gain',
  'plant-bd-pct': 'loss',
  'total-downtime-hours': 'loss',
  'total-breakdowns': 'loss',
};

/** The lead figure of the headline group. */
export const HERO = 'fleet-availability';

/** The register each count of machines opens: the Machines register's own page ids (the total has no page of its own). */
export const REGISTER: Record<string, string> = {
  utilities: 'util',
  'dg-sets': 'dg',
  'cnc-machines': 'machines',
  'conventional-machines': 'conv',
  'process-machines': 'proc',
};

export const ICON: Record<string, IconName> = {
  'fleet-availability': 'gauge',
  'plant-bd-pct': 'gauge',
  'total-downtime-hours': 'clock',
  'total-breakdowns': 'problems',
  'pm-hours': 'wrench',
  'no-downtime-hours': 'check',
  'plant-events': 'alert',
  'breakdown-free': 'check',
  'avg-complaints-per-day': 'list',
  'avg-bd-hours-per-day': 'clock',
  'avg-bd-hours-per-machine': 'machines',
};

/** What each figure covers, said on its card: the span the engine reads for it. */
export const COVER: Record<string, string> = {
  'fleet-availability': 'v2d.cover.ytd',
  'plant-bd-pct': 'v2d.cover.ytd',
  'plant-events': 'v2d.cover.ytd',
  'breakdown-free': 'v2d.cover.clean',
  'total-machines': 'v2d.cover.now',
  utilities: 'v2d.cover.now',
  'dg-sets': 'v2d.cover.now',
  'cnc-machines': 'v2d.cover.now',
  'conventional-machines': 'v2d.cover.now',
  'process-machines': 'v2d.cover.now',
};

export const WHAT: Record<string, string> = {
  'fleet-availability': 'v2d.fig.fleet-availability.what',
  'plant-bd-pct': 'v2d.fig.plant-bd-pct.what',
  'total-breakdowns': 'v2d.fig.total-breakdowns.what',
  'total-downtime-hours': 'v2d.fig.total-downtime-hours.what',
  'pm-hours': 'v2d.fig.pm-hours.what',
  'no-downtime-hours': 'v2d.fig.no-downtime-hours.what',
  'plant-events': 'v2d.fig.plant-events.what',
  'breakdown-free': 'v2d.fig.breakdown-free.what',
  'avg-complaints-per-day': 'v2d.fig.avg-complaints-per-day.what',
  'avg-bd-hours-per-day': 'v2d.fig.avg-bd-hours-per-day.what',
  'avg-bd-hours-per-machine': 'v2d.fig.avg-bd-hours-per-machine.what',
  'total-machines': 'v2d.fig.total-machines.what',
  utilities: 'v2d.fig.utilities.what',
  'dg-sets': 'v2d.fig.dg-sets.what',
  'cnc-machines': 'v2d.fig.cnc-machines.what',
  'conventional-machines': 'v2d.fig.conventional-machines.what',
  'process-machines': 'v2d.fig.process-machines.what',
};

export const MORE: Record<string, string> = {
  'fleet-availability': 'v2d.fig.fleet-availability.more',
  'plant-bd-pct': 'v2d.fig.plant-bd-pct.more',
  'total-breakdowns': 'v2d.fig.total-breakdowns.more',
  'total-downtime-hours': 'v2d.fig.total-downtime-hours.more',
  'pm-hours': 'v2d.fig.pm-hours.more',
  'no-downtime-hours': 'v2d.fig.no-downtime-hours.more',
  'plant-events': 'v2d.fig.plant-events.more',
  'breakdown-free': 'v2d.fig.breakdown-free.more',
  'avg-complaints-per-day': 'v2d.fig.avg-complaints-per-day.more',
  'avg-bd-hours-per-day': 'v2d.fig.avg-bd-hours-per-day.more',
  'avg-bd-hours-per-machine': 'v2d.fig.avg-bd-hours-per-machine.more',
};
