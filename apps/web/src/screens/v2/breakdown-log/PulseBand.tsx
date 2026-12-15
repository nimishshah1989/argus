import { useTranslation } from 'react-i18next';
import { ChartCard } from '../../../ui/v2/chart-card.js';
import { TileSet } from '../../../ui/v2/tile-set.js';
import type { LogPulse } from './pulse.js';
import { hoursText, pulseCards } from './pulse-cards.js';
import './elevate-log.css';

/** The machines that lost the most hours this week, each a button that narrows the log to it. */
function Hardest({ pulse, onMachine }: { pulse: LogPulse; onMachine: (machine: string) => void }) {
  const { t } = useTranslation();
  const worst = pulse.hardest[0]?.hours ?? 0;
  return (
    <section className="v2-card v2-pad v2-log-hardest" aria-label={t('logPulse.hardest.title')}>
      <h2 className="v2-h2">{t('logPulse.hardest.title')}</h2>
      <p className="v2-sub">{t('logPulse.hardest.sub')}</p>
      {pulse.hardest.length === 0 ? (
        <p className="v2-sub">{t('logPulse.hardest.none')}</p>
      ) : (
        <ol className="v2-log-hardest-list">
          {pulse.hardest.map((hit) => (
            <li key={hit.machine}>
              <button
                type="button"
                className="v2-log-hardest-row"
                // The name is what it shows (WCAG 2.5.3); what pressing does is the card's line and the title.
                title={t('logPulse.hardest.show', { machine: hit.machine })}
                onClick={() => onMachine(hit.machine)}
              >
                <span className="v2-log-hardest-name v2-num">{hit.machine}</span>
                <span className="v2-log-hardest-figures">
                  {hit.count === 1
                    ? t('logPulse.hardest.lineOne', { hours: hoursText(hit.hours) })
                    : t('logPulse.hardest.line', { count: hit.count, hours: hoursText(hit.hours) })}
                </span>
                <span
                  className="v2-log-hardest-bar"
                  aria-hidden="true"
                  style={{ ['--v2-share' as string]: worst > 0 ? hit.hours / worst : 0 }}
                />
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/**
 * The log's pulse, above the table: the last day and the last week against the plant's own normal, the last 30 days
 * as a combo, and the machines that hurt most this week, one press from narrowing the log to them.
 */
export function LogPulseBand({
  pulse,
  onMachine,
}: {
  pulse: LogPulse;
  onMachine: (machine: string) => void;
}) {
  const { t } = useTranslation();
  const cards = pulseCards(pulse, (key, values) => t(key, { ...values }));
  return (
    <div className="v2-log-pulse">
      <TileSet items={cards.tiles.map((kpi) => ({ kpi, n: Number.NaN }))} />
      <div className="v2-log-pulse-row">
        <ChartCard spec={cards.chart.spec} sub={cards.chart.sub} aria={cards.chart.aria} />
        <Hardest pulse={pulse} onMachine={onMachine} />
      </div>
    </div>
  );
}
