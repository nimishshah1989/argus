import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { FlowMonth } from '@uptimo/domain/workflow';
import { Panel } from '../../../ui/v2/panel.js';
import { dailyCombo, hours } from './model.js';

const W = 720;
const H = 160;
const PAD = 24;
const at = (from: number): CSSProperties => ({ '--from': from }) as CSSProperties;

function Legend({ raised, hours: h }: { raised: number; hours: string }) {
  const { t } = useTranslation();
  return (
    <ul className="v2-wf-key">
      <li>
        <span className="v2-wf-swatch" data-series="raised" />
        {t('wflow.daily.raised', { max: raised })}
      </li>
      <li>
        <span className="v2-wf-swatch" data-series="logged" />
        {t('wflow.daily.logged', { max: h })}
      </li>
    </ul>
  );
}

/**
 * Day by day (his combo recipe, catalogue pattern 3): breakdowns raised as bars on the left scale, hours logged as a
 * line on the right, so a day with many breakdowns and few hours logged stands out. Every day is named for a hover
 * and a screen reader; the numbers sit in a table under the chart.
 */
export function DayByDay({ flow, onDay }: { flow: FlowMonth; onDay: (date: string) => void }) {
  const { t } = useTranslation();
  const days = dailyCombo(flow);
  const maxRaised = Math.max(1, ...days.map((d) => d.raised));
  const maxMin = Math.max(60, ...days.map((d) => d.loggedMin));
  const step = (W - PAD * 2) / Math.max(1, days.length);
  const x = (i: number) => PAD + i * step + step / 2;
  const yBar = (n: number) => ((H - PAD) * n) / maxRaised;
  const yLine = (min: number) => H - PAD - ((H - PAD * 2) * min) / maxMin;
  const line = days.map((d, i) => `${x(i).toFixed(1)},${yLine(d.loggedMin).toFixed(1)}`).join(' ');
  // Nothing raised and nothing logged all month: say so, not a flat line under "up to 1" (29 Dec polish).
  if (days.every((d) => d.raised === 0 && d.loggedMin === 0))
    return (
      <Panel title={t('wflow.daily')} sub={t('wflow.daily.sub')}>
        <p className="v2-sub">{t('wflow.daily.none')}</p>
      </Panel>
    );
  return (
    <Panel title={t('wflow.daily')} sub={t('wflow.daily.sub')}>
      <Legend raised={maxRaised} hours={hours(maxMin)} />
      <svg
        className="v2-wf-combo"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={t('wflow.daily')}
        preserveAspectRatio="none"
      >
        <line className="v2-wf-axis" x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} />
        {days.map((d, i) => (
          <g key={d.date} className="v2-wf-col" onClick={() => onDay(d.date)}>
            <title>
              {t('wflow.daily.day', { date: d.date, n: d.raised, h: hours(d.loggedMin) })}
            </title>
            <rect className="v2-wf-hit" x={x(i) - step / 2} y={0} width={step} height={H - PAD} />
            {d.raised > 0 ? (
              <rect
                className="v2-wf-bar"
                x={x(i) - step * 0.3}
                y={H - PAD - yBar(d.raised)}
                width={step * 0.6}
                height={yBar(d.raised)}
              />
            ) : null}
          </g>
        ))}
        <polyline className="v2-wf-line" points={line} />
      </svg>
      <div className="v2-wf-bands" aria-hidden="true">
        {days.map((d, i) =>
          i % 5 === 0 ? (
            <span key={d.date} className="v2-wf-tick" style={at((x(i) / W) * 100)}>
              {Number(d.date.slice(8))}
            </span>
          ) : null,
        )}
      </div>
    </Panel>
  );
}
