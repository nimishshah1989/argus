import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { FromList } from '../desk/parts.js';
import {
  FLEET_FILTERS,
  shownFleet,
  type Fleet,
  type FleetFilter,
  type FleetTile,
} from './fleet.js';

/** A stop's ticket opens from Live and comes back here on close, as the columns' rows do. */
const FROM: FromList = { from: '/desk/board' };

const TINT: Record<FleetTile['status'], string> = {
  running: '',
  stopped: 'board-fill-loss',
  progress: 'board-fill-plan',
  waiting: 'board-fill-risk',
  support: 'board-fill-risk',
};

function Tile({ tile }: { tile: FleetTile }) {
  const { t } = useTranslation();
  const to = tile.ticketId
    ? `/desk/${encodeURIComponent(tile.ticketId)}`
    : `/analytics/machines/${encodeURIComponent(tile.id)}`;
  const label = tile.word
    ? t('live.fleet.tileStopped', { code: tile.code, word: tile.word })
    : t('live.fleet.tileRunning', { code: tile.code });
  return (
    <li>
      <Link
        to={to}
        state={tile.ticketId ? FROM : undefined}
        className={`board-fleet-tile ${TINT[tile.status]}`}
        data-status={tile.status}
        aria-label={label}
      >
        <span className="board-fleet-code">
          {
            tile.code // ui-allow: entity-code the tile itself is the link to the machine or its ticket
          }
        </span>
        {tile.word ? <span className="board-fleet-word">{tile.word}</span> : null}
        {tile.people ? <span className="board-fleet-people">{tile.people}</span> : null}
      </Link>
    </li>
  );
}

/**
 * Every machine at once (Bhaven's review row 80), as the old phone app's Live screen: filter chips with their counts,
 * a "Find a machine" box, then a tile per machine by segment and type. A stopped tile opens its ticket; a running one
 * opens the machine page.
 */
export function FleetSection({ fleet }: { fleet: Fleet }): ReactNode {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<FleetFilter>('all');
  const [search, setSearch] = useState('');
  const shown = useMemo(() => shownFleet(fleet, filter, search), [fleet, filter, search]);
  return (
    <section aria-label={t('live.fleet.title')} className="v2-card v2-pad v2-stack v2-gap-12">
      <div className="v2-card-head">
        <h2 className="v2-h2">{t('live.fleet.title')}</h2>
      </div>
      <div className="v2-row v2-gap-8 flex-wrap" role="group" aria-label={t('live.fleet.filters')}>
        {FLEET_FILTERS.map((key) => (
          <button
            key={key}
            type="button"
            className={`v2-btn v2-btn-small ${filter === key ? 'v2-btn-primary' : ''}`}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {t('live.fleet.chip', {
              label: t(`live.fleet.filter.${key}`),
              count: fleet.counts[key],
            })}
          </button>
        ))}
      </div>
      <label className="v2-stack v2-gap-4">
        <span className="v2-sub">{t('live.fleet.find')}</span>
        <input
          type="search"
          className="v2-input"
          value={search}
          placeholder={t('live.fleet.findHint')}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {shown.length === 0 ? <p className="v2-sub">{t('live.fleet.none')}</p> : null}
      {shown.map((segment) => (
        <section key={segment.id} aria-label={segment.name} className="v2-stack v2-gap-8">
          <h3 className="board-fleet-segment">
            {segment.name} <span className="v2-sub">{segment.count}</span>
          </h3>
          {segment.types.map((type) => (
            <div key={type.name} className="v2-stack v2-gap-4">
              <h4 className="board-fleet-type">{type.name}</h4>
              <ul className="board-fleet-tiles">
                {type.tiles.map((tile) => (
                  <Tile key={tile.id} tile={tile} />
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
      <p className="v2-sub">{t('live.fleet.workRequests', { count: fleet.workRequests })}</p>
    </section>
  );
}
