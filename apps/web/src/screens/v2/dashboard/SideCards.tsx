import { useTranslation } from 'react-i18next';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { LinkButton } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';
import { Segs } from '../../../ui/v2/points.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import type { DownModel, TeamLoadModel } from './model.js';

/** "Down right now": each stopped machine with its cell and hours down, and the way to its ticket on the desk. */
function Down({ down }: { down: DownModel }) {
  return (
    <Panel title={down.title} sub={down.sub}>
      <div className="v2-stack v2-gap-8">
        {down.rows.map((row) => (
          <div key={row.id} className="v2-row v2-gap-8">
            <Segs point={row.machine} />
            {row.cell ? <span className="v2-sub">{row.cell}</span> : null}
            <b className="v2-seg v2-seg-loss v2-num">{row.hours}</b>
            <a href={row.href}>{row.open}</a>
          </div>
        ))}
        {down.more ? <p className="v2-sub">{down.more}</p> : null}
      </div>
    </Panel>
  );
}

/** "Team load": who carries the month's open actions, the ones nobody owns, and the way to Team Focus. */
export function TeamLoad({ load, home = false }: { load: TeamLoadModel; home?: boolean }) {
  const { t } = useTranslation();
  // On Team Focus itself (Bhaven's review row 16) the way to Team Focus would lead back to the same page.
  const aside = home ? undefined : <LinkButton href={load.link.href}>{load.link.label}</LinkButton>;
  return (
    <Panel title={load.title} aside={aside}>
      <div className="v2-stack v2-gap-8">
        {load.takeaway ? <Takeaway data={load.takeaway} /> : null}
        {load.people.map((person) => (
          <div key={person.chip.id} className="v2-row v2-gap-8">
            <EntityChip {...person.chip} />
            <span className="v2-sub v2-num">{person.text}</span>
          </div>
        ))}
        {load.people.length === 0 ? <p className="v2-sub">{t('v2d.side.loadNone')}</p> : null}
        {load.unowned ? <p>{load.unowned}</p> : null}
      </div>
    </Panel>
  );
}

/**
 * The cards beside the inbox (ADR 0072 decision 3, wireframe S01's aside). A card whose data could not be read is left
 * out; "PM this week" is not built, because Today does not read the PM calendar.
 */
export function SideCards({
  down,
  teamLoad,
}: {
  down: DownModel | null;
  teamLoad: TeamLoadModel | null;
}) {
  const { t } = useTranslation();
  if (!down && !teamLoad) return null;
  return (
    <aside className="v2-stack v2-gap-12" aria-label={t('v2d.side.label')}>
      {down ? <Down down={down} /> : null}
      {teamLoad ? <TeamLoad load={teamLoad} /> : null}
    </aside>
  );
}
