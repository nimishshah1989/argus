/* eslint-disable i18next/no-literal-string -- routes, class names and icon names only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import type { TravelTeam, TravelTeamRow } from '@uptimo/shared';
import { getMe } from '../../../api.js';
import { holds } from '../../../data/index.js';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { DataTable, type Column, type FilterChip } from '../../../ui/v2/data-table.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { ScreenStates } from '../../../ui/v2/screen-states.js';
import { loadedOf } from './loaded.js';
import { DeskFrame } from '../desk/Frame.js';
import { downloadTeamExcel, useClaim, useSign, useTeam } from './api.js';
import { inr, kmText, monthLabel } from './model.js';
import { TRAVEL_PATH, TRAVEL_TEAM_PATH, travelClaimPath } from './paths.js';
import {
  MonthBar,
  RefusedNotice,
  SignBar,
  StateLine,
  StatusTag,
  StepsCard,
  TripsTable,
} from './parts.js';
import {} from './trip-form.js';

import { thisMonthOf, useMonth } from './month.js';
import { waitsFor } from './who.js';
import { PdfButton } from './pages.js';

function useTeamColumns(): Column<TravelTeamRow>[] {
  const { t } = useTranslation();
  return [
    { key: 'name', label: t('travel.team.col.person'), sortBy: (r) => r.name, cell: (r) => r.name },
    {
      key: 'status',
      label: t('travel.team.col.status'),
      cell: (r) => <StatusTag status={r.status} />,
    },
    {
      key: 'waiting',
      label: t('travel.team.col.waiting'),
      cell: (r) => waitsFor(t, r.waitingRoles) ?? '',
    },
    {
      key: 'trips',
      label: t('travel.team.col.trips'),
      numeric: true,
      sortBy: (r) => r.trips,
      cell: (r) => r.trips,
    },
    {
      key: 'km',
      label: t('travel.col.km'),
      numeric: true,
      sortBy: (r) => r.km,
      cell: (r) => kmText(r.km),
    },
    {
      key: 'amount',
      label: t('travel.col.amount'),
      numeric: true,
      sortBy: (r) => r.amountPaise,
      cell: (r) => inr(r.amountPaise),
    },
  ];
}

function useTeamChips(rows: readonly TravelTeamRow[]): FilterChip<TravelTeamRow>[] {
  const { t } = useTranslation();
  const mine = rows.filter((r) => r.canSign).length;
  const waiting = rows.filter((r) => r.status === 'waiting').length;
  return [
    { key: 'all', label: t('travel.team.chip.all', { n: rows.length }) },
    ...(mine > 0
      ? [
          {
            key: 'mine',
            label: t('travel.team.chip.mine', { n: mine }),
            test: (r: TravelTeamRow) => r.canSign,
          },
        ]
      : []),
    {
      key: 'waiting',
      label: t('travel.team.chip.waiting', { n: waiting }),
      test: (r: TravelTeamRow) => r.status === 'waiting',
    },
  ];
}

function ExcelButton({ month }: { month: string }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Button
        tier="secondary"
        icon="download"
        small
        onClick={() => {
          setFailed(false);
          downloadTeamExcel(month).catch(() => setFailed(true));
        }}
      >
        {t('travel.team.excel')}
      </Button>
      {failed ? <ErrorNotice error={t('travel.pdfFailed')} /> : null}
    </>
  );
}

function RatesLine({ team }: { team: TravelTeam }) {
  const { t } = useTranslation();
  const rate = (paise: number | null) =>
    paise === null ? t('travel.noRate') : `₹${(paise / 100).toFixed(2)}`;
  return (
    <p className="v2-sub v2-travel-rates">
      {t('travel.team.rates', {
        two: rate(team.rates.twoWheeler),
        four: rate(team.rates.fourWheeler),
      })}{' '}
      {team.canSetRates ? (
        <Link to="/settings/travel-rates">{t('travel.team.setRates')}</Link>
      ) : null}
    </p>
  );
}

function TeamBody({ team, onMonth }: { team: TravelTeam; onMonth: (month: string) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const columns = useTeamColumns();
  const chips = useTeamChips(team.rows);
  return (
    <div className="v2-stack v2-travel">
      <MonthBar
        month={team.month}
        thisMonth={thisMonthOf(team.month)}
        onMonth={onMonth}
        aside={<RatesLine team={team} />}
      />
      <DataTable
        rows={[...team.rows].sort((a, b) => Number(b.canSign) - Number(a.canSign))}
        rowKey={(r) => r.claimId}
        rowLabel={(r) => r.name}
        columns={columns}
        filters={chips}
        text={(r) => r.name}
        onOpen={(r) => navigate(travelClaimPath(r.claimId))}
        total={[
          t('travel.total'),
          '',
          '',
          team.totals.trips,
          kmText(team.totals.km),
          inr(team.totals.amountPaise),
        ]}
        words={{
          title: t('travel.team.title'),
          search: t('travel.team.search', { count: team.rows.length }),
          showing: t('v2p.showing'),
          noResults: t('travel.team.none'),
          empty: t('travel.team.none'),
          open: t('travel.team.open'),
        }}
      />
    </div>
  );
}

/** `/desk/travel/team`: every person's month, the ones waiting for the reader first; each opens its claim page. */
export function TravelTeamPage(): ReactNode {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const allowed = me !== undefined && holds(me.role, 'travel.team');
  const [month, setMonth] = useMonth();
  const read = useTeam(month, allowed);
  if (me !== undefined && !allowed) return <Navigate to={TRAVEL_PATH} replace />;
  return (
    <DeskFrame
      title={t('travel.team.title')}
      current="team"
      actions={read.data ? <ExcelButton month={read.data.month} /> : null}
    >
      <ScreenStates loaded={loadedOf(read)}>
        {(team) => <TeamBody team={team} onMonth={setMonth} />}
      </ScreenStates>
    </DeskFrame>
  );
}

/** `/desk/travel/claims/:id`: one person's month as a full page, with Approve and Send back when it is the reader's turn. */
export function TravelClaimPage(): ReactNode {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'gu' ? 'gu-IN' : 'en-IN';
  const { id = '' } = useParams();
  const read = useClaim(id);
  const sign = useSign();
  const title = read.data ? `${t('travel.title')} · ${read.data.person.name}` : t('travel.title');
  return (
    <DeskFrame
      title={title}
      current="team"
      actions={read.data ? <PdfButton claim={read.data} /> : null}
    >
      <ScreenStates loaded={loadedOf(read)}>
        {(claim) => (
          <div className="v2-stack v2-travel">
            <div className="v2-travel-month">
              <Link
                className={tierClass('ghost', true)}
                to={`${TRAVEL_TEAM_PATH}?month=${claim.month}`}
              >
                ‹ {t('travel.team.title')}
              </Link>
              <h2 className="v2-h2">{monthLabel(claim.month, locale)}</h2>
              <StateLine claim={claim} />
            </div>
            <RefusedNotice claim={claim} />
            {claim.signStep && claim.id ? (
              <SignBar
                pending={sign.isPending}
                error={sign.error}
                onSign={(decision, note) =>
                  sign.mutate({
                    id: claim.id!,
                    body: { decision, ...(note.trim() ? { note: note.trim() } : {}) },
                  })
                }
              />
            ) : null}
            <TripsTable claim={claim} remark />
            <StepsCard claim={claim} />
          </div>
        )}
      </ScreenStates>
    </DeskFrame>
  );
}
