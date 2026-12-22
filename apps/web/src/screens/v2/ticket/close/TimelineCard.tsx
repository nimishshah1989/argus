import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { CloseTimeline } from '../../../../components/closeTimeline.js';
import { formatClock, formatMinutes } from '../../../../components/format.js';
import { MinuteTiles, StretchTimeline, type StretchRow } from '../../../../ui/v2/close-kit.js';

/** The word for each moment; the finish is the close screen's own. */
const MOMENT_KEYS: Record<string, string> = {
  down: 'timeline.down',
  start: 'timeline.start',
  pickup: 'timeline.pickup',
  pause: 'timeline.pause',
  resume: 'timeline.resume',
  transfer: 'timeline.transfer',
  running: 'timeline.running',
  stopped: 'timeline.stopped',
  finish: 'closes.timeline.finish',
};

/** "Repair 11 min = 8 min working + 1 min paused + 2 min waiting for pickup": the parts that are not zero. */
export function repairNote(t: TFunction, timeline: CloseTimeline): string | undefined {
  if (!timeline.adds) return undefined;
  const { workingMin, pausedMin, pickupMin } = timeline.parts;
  if (pausedMin === 0 && pickupMin === 0) return undefined;
  return [
    ['closes.gap.working', workingMin],
    ['closes.gap.paused', pausedMin],
    ['closes.gap.pickup', pickupMin],
  ]
    .filter(([, minutes]) => (minutes as number) > 0)
    .map(([key, minutes]) => t(key as string, { time: formatMinutes(minutes as number) }))
    .join(' + ');
}

/** Each moment from the report to the finish, and the minutes of the stretch between them. */
export function timelineRows(t: TFunction, timeline: CloseTimeline, zone?: string): StretchRow[] {
  return timeline.steps.map((step, index) => {
    const state = step.running ? 'running' : (step.state ?? undefined);
    return {
      key: `${index}-${step.type}`,
      label: t(MOMENT_KEYS[step.type] ?? step.type),
      time: formatClock(step.at.toISOString(), zone),
      gap:
        step.minutes === null || !state
          ? undefined
          : t(`closes.gap.${state}`, { time: formatMinutes(step.minutes) }),
      state,
    };
  });
}

export function TimelineCard({ timeline, zone }: { timeline: CloseTimeline; zone?: string }) {
  const { t } = useTranslation();
  return (
    <StretchTimeline title={t('closes.timeline.title')} rows={timelineRows(t, timeline, zone)} />
  );
}

/** Response, Repair (with its parts) and Downtime, and the sum they make when they make one. */
export function CloseFigures({ timeline }: { timeline: CloseTimeline }) {
  const { t } = useTranslation();
  const figs = timeline.figures;
  const parts = repairNote(t, timeline);
  return (
    <>
      <MinuteTiles
        tiles={[
          { label: t('closes.tile.response'), value: formatMinutes(figs.responseMin) },
          { label: t('closes.tile.repair'), value: formatMinutes(figs.repairMin) },
          { label: t('closes.tile.downtime'), value: formatMinutes(figs.downtimeMin) },
        ]}
      />
      {timeline.adds ? (
        <p className="v2-sub">
          {t('closes.sum', {
            downtime: formatMinutes(figs.downtimeMin),
            response: formatMinutes(figs.responseMin),
            repair: formatMinutes(figs.repairMin),
          })}
          {parts ? <br /> : null}
          {parts ? t('closes.repairSum', { repair: formatMinutes(figs.repairMin), parts }) : null}
        </p>
      ) : null}
    </>
  );
}
