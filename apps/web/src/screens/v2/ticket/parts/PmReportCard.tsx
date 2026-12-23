import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { PM_MEASUREMENT_LABELS, type PmChecklistItem } from '@uptimo/shared/pm';
import type { PmReport } from '../../../../api.js';
import { Panel } from '../../../../ui/v2/panel.js';
import { pmReadingText, pmTickText } from '../../pm-points.js';
import { Facts } from './Facts.js';

/** The machine meter's key inside `readings` (R6/R8); every other key is a `<point>.<metric>` reading item. */
const METER_KEY = 'meter';

/** A reading's name: the form's own words with the unit when the plan has the point, else the measurement label. */
function readingLabel(t: TFunction, key: string, items: Map<string, PmChecklistItem>): string {
  if (key === METER_KEY) return t('pm.report.meter');
  const item = items.get(key);
  if (item) return pmReadingText(item);
  const metric = key.split('.')[1] ?? key;
  return PM_MEASUREMENT_LABELS[metric] ?? key;
}

/** A point's name for the lists: its form words when the plan has them, else its id. */
function pointLabel(id: string, items: Map<string, PmChecklistItem>): string {
  const item = items.get(id);
  if (!item) return id;
  return item.kind === 'tick' ? pmTickText(item) : pmReadingText(item);
}

/**
 * The filed PM report (v1 `PmReportCard`, ticket 49c; ADR 0276): how many points were ticked, which were not done,
 * the readings with their units, the note on each point, the comment on each section, the closing comment and who
 * filed it. `doneBy` is the acting person's id, printed as their name.
 */
export function PmReportCard({
  report,
  names,
  checklist = [],
}: {
  report: PmReport;
  names: Record<string, string>;
  checklist?: readonly PmChecklistItem[];
}) {
  const { t } = useTranslation();
  const items = new Map(checklist.map((item) => [item.id, item]));
  const done = Math.max(0, report.total - report.undone.length);
  const person = report.doneBy ? names[report.doneBy] : undefined;
  const rows = [
    { label: t('pm.close.checklist'), value: t('pm.report.points', { done, total: report.total }) },
    ...(report.undone.length
      ? [
          {
            label: t('pm.report.undone'),
            value: report.undone.map((id) => pointLabel(id, items)).join('; '),
          },
        ]
      : []),
    ...(report.undoneReason
      ? [{ label: t('pm.report.undoneReason'), value: report.undoneReason }]
      : []),
    ...Object.entries(report.readings).map(([key, value]) => ({
      label: readingLabel(t, key, items),
      value: String(value),
    })),
    ...Object.entries(report.notes ?? {}).map(([id, text]) => ({
      label: pointLabel(id, items),
      value: text,
    })),
    ...Object.entries(report.sectionComments ?? {}).map(([section, text]) => ({
      label: t('pm.report.sectionComment', { section }),
      value: text,
    })),
    ...(report.comments ? [{ label: t('pm.report.comment'), value: report.comments }] : []),
    ...(person ? [{ label: t('pm.report.doneBy'), value: person }] : []),
  ];
  return (
    <Panel title={t('pm.report.title')}>
      <Facts rows={rows} />
    </Panel>
  );
}
