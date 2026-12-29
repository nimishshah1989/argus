/* eslint-disable i18next/no-literal-string -- routes, class names and data attributes only; every visible word goes through t() */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import type { FloorLive, FloorLivePerson } from '@uptimo/shared';
import { holds } from '../../../data/index.js';
import { Button, PageActions, tierClass } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { getLive, LIVE_KEY } from './api.js';
import { ExcelPanel } from './ExcelPanel.js';
import { useRole } from './Frame.js';
import {
  clock,
  isProblem,
  linkPath,
  mainShift,
  personPath,
  problemLines,
  RULES_PATH,
  SCREENS_PATH,
  shiftWord,
  tiles,
  type Words,
} from './model.js';
import { EveryoneTable } from './EveryoneTable.js';

function Tiles({ live, t }: { live: FloorLive; t: Words }) {
  return (
    <div className="v2-fp-tiles">
      {tiles(live).map((tile) => (
        <section
          key={tile.id}
          className="v2-card v2-fp-tile"
          data-look={tile.look && tile.value > 0 ? '' : undefined}
        >
          <div className="v2-fp-tile-value">{tile.value}</div>
          <div className="v2-fp-tile-label">{t(`fphone.tile.${tile.id}`)}</div>
        </section>
      ))}
    </div>
  );
}

function Looks({ live, t }: { live: FloorLive; t: Words }) {
  const looks = live.people.filter((p) => isProblem(p.status));
  return (
    <Panel title={t('fphone.look.title', { count: looks.length })}>
      {looks.length === 0 ? <p className="v2-sub">{t('fphone.look.none')}</p> : null}
      <div className="v2-fp-looks">
        {looks.map((p) => (
          <LookCard key={p.personId} p={p} live={live} t={t} />
        ))}
      </div>
    </Panel>
  );
}

function LookCard({ p, live, t }: { p: FloorLivePerson; live: FloorLive; t: Words }) {
  const [what, why] = problemLines(p, live, t);
  return (
    <article className="v2-fp-look" data-status={p.status}>
      <div>
        <p className="v2-fp-look-who">{p.cell ? `${p.name} · ${p.cell}` : p.name}</p>
        <p>{what}</p>
        <p className="v2-fp-why">{why}</p>
      </div>
      <Link className={tierClass('ghost')} to={personPath(p.personId)}>
        {t('fphone.openLog')}
      </Link>
    </article>
  );
}

function headLine(live: FloorLive, t: Words): string {
  const time = clock(live.now, live.timeZone);
  const shift = mainShift(live.people);
  const count = live.people.length + live.noPhone;
  return shift
    ? t('fphone.head', { shift: shiftWord(shift, live.timeZone, t), count, time })
    : t('fphone.head.noShift', { count: live.people.length, time });
}

/** S76: everyone with a floor phone now, problems first, with the counts and the Excel. */
export function LiveView() {
  const { t } = useTranslation();
  const tr = t as unknown as Words;
  const role = useRole();
  const navigate = useNavigate();
  const [excel, setExcel] = useState(false);
  const live = useQuery({ queryKey: LIVE_KEY, queryFn: getLive, refetchInterval: 30_000 });
  if (live.isPending) return <Skeleton blocks={3} />;
  if (live.isError) return <ErrorState onRetry={() => void live.refetch()} />;
  return (
    <div className="v2-crud v2-fp-page">
      <PageActions context={<p className="v2-sub">{headLine(live.data, tr)}</p>}>
        {holds(role, 'floor.manage') ? (
          <Button tier="secondary" onClick={() => navigate(SCREENS_PATH)}>
            {t('fphone.codeScreens')}
          </Button>
        ) : null}
        {holds(role, 'floor.settings') ? (
          <Button tier="secondary" onClick={() => navigate(RULES_PATH)}>
            {t('fphone.rules')}
          </Button>
        ) : null}
        <Button primary icon="download" onClick={() => setExcel(true)}>
          {t('fphone.excel')}
        </Button>
      </PageActions>
      <Tiles live={live.data} t={tr} />
      <Looks live={live.data} t={tr} />
      <EveryoneTable
        live={live.data}
        t={tr}
        canLink={holds(role, 'floor.manage')}
        linkTo={linkPath}
      />
      <ExcelPanel live={live.data} open={excel} />
    </div>
  );
}
