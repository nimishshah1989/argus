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

/** "1 min paused + 2 min waiting for pickup": the parts of Waiting, when there are two. */
export function waitingNote(t: TFunction, timeline: CloseTimeline): string | undefined {
  const { pausedMin, pickupMin } = timeline.parts;
  if (!timeline.adds || pausedMin === 0 || pickupMin === 0) return undefined;
  return [
    t('closes.gap.paused', { time: formatMinutes(pausedMin) }),
    t('closes.gap.pickup', { time: formatMinutes(pickupMin) }),
  ].join(' + ');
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

/**
 * Response, Repair, Waiting and Downtime as Bhaven defines them (note D6): repair is hands-on work, waiting is the
 * time paused or waiting for pickup, and downtime is their sum with the response. The stored repair figure (from the
 * first start, waits inside, DOMAIN §5) still goes to the report, unchanged; when the stretches can't tell the story
 * alone, the domain's three figures show as before.
 */
/** Why the screen shows three boxes, each as its own whole key so the catalogue check sees them. */
const WHY_KEYS = {
  running: 'closes.why.running',
  irregular: 'closes.why.irregular',
  overridden: 'closes.why.overridden',
} as const;

export function CloseFigures({ timeline }: { timeline: CloseTimeline }) {
  const { t } = useTranslation();
  const figs = timeline.figures;
  const { workingMin, pausedMin, pickupMin } = timeline.parts;
  const waitingMin = pausedMin + pickupMin;
  const response = { label: t('closes.tile.response'), value: formatMinutes(figs.responseMin) };
  const downtime = { label: t('closes.tile.downtime'), value: formatMinutes(figs.downtimeMin) };
  if (!timeline.adds) {
    return (
      <>
        <MinuteTiles
          tiles={[
            response,
            { label: t('closes.tile.repair'), value: formatMinutes(figs.repairMin) },
            downtime,
          ]}
        />
        {timeline.why ? <p className="v2-sub">{t(WHY_KEYS[timeline.why])}</p> : null}
      </>
    );
  }
  const waiting = waitingNote(t, timeline);
  return (
    <>
      <MinuteTiles
        tiles={[
          response,
          { label: t('closes.tile.repair'), value: formatMinutes(workingMin) },
          { label: t('closes.tile.waiting'), value: formatMinutes(waitingMin) },
          downtime,
        ]}
      />
      <p className="v2-sub">
        {t('closes.sum', {
          downtime: formatMinutes(figs.downtimeMin),
          response: formatMinutes(figs.responseMin),
          waiting: formatMinutes(waitingMin),
          repair: formatMinutes(workingMin),
        })}
        {waiting ? <br /> : null}
        {waiting
          ? t('closes.waitingSum', { waiting: formatMinutes(waitingMin), parts: waiting })
          : null}
      </p>
    </>
  );
}
