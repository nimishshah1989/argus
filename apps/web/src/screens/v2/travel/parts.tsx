/* eslint-disable i18next/no-literal-string -- class names, keys and icon names only; every visible word goes through t() */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TravelClaim, TravelStatus, TravelTrip } from '@uptimo/shared';
import { describeFailure } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { KeyPill, type PillTone } from '../../../ui/v2/key-pill.js';
import { ErrorNotice, Notice } from '../../../ui/v2/notice.js';
import { dayLabel, inr, kmText, monthLabel, shiftMonth } from './model.js';
import { waitsFor } from './who.js';
import './travel.css';

export const STATUS_TONE: Record<TravelStatus, PillTone> = {
  draft: 'neutral',
  waiting: 'decide',
  approved: 'gain',
  refused: 'loss',
};

export function StatusTag({ status }: { status: TravelStatus }) {
  const { t } = useTranslation();
  return <KeyPill tone={STATUS_TONE[status]} text={t(`travel.status.${status}`)} />;
}

/** `‹ December 2026 ›`: the month the page shows; never past this month. */
export function MonthBar({
  month,
  thisMonth,
  onMonth,
  state,
  aside,
}: {
  month: string;
  thisMonth: string;
  onMonth: (month: string) => void;
  /** Where the month stands, right after its arrows. */
  state?: ReactNode;
  /** Far right: whose month it is ("For"). */
  aside?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  return (
    <div className="v2-travel-month">
      <button
        type="button"
        className="v2-btn v2-btn-ghost v2-btn-small"
        aria-label={t('travel.month.prev')}
        onClick={() => onMonth(shiftMonth(month, -1))}
      >
        ‹
      </button>
      <h2 className="v2-h2">{monthLabel(month, i18n.language === 'gu' ? 'gu-IN' : 'en-IN')}</h2>
      <button
        type="button"
        className="v2-btn v2-btn-ghost v2-btn-small"
        aria-label={t('travel.month.next')}
        disabled={month >= thisMonth}
        onClick={() => onMonth(shiftMonth(month, 1))}
      >
        ›
      </button>
      {state}
      <span className="v2-travel-spacer" />
      {aside}
    </div>
  );
}

function useTripColumns(): Column<TravelTrip>[] {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'gu' ? 'gu-IN' : 'en-IN';
  // one trip cell: the route, then how it was made (times, km each, vehicle and its rate), then the note; so the
  // table keeps two number columns and reads as cards on a phone (no sideways scroll)
  const route = (r: TravelTrip) => (
    <span className="v2-travel-route">
      {`${r.from} → ${r.to}`}
      <small className="v2-sub">
        {t('travel.how', {
          times: r.times,
          km: kmText(r.kmEach),
          vehicle: t(`travel.vehicle.${r.vehicle}`),
          rate: (r.ratePaise / 100).toFixed(2),
        })}
      </small>
      {r.note ? <small className="v2-sub">{r.note}</small> : null}
    </span>
  );
  return [
    {
      key: 'date',
      label: t('travel.col.date'),
      sortBy: (r) => r.date,
      cell: (r) => dayLabel(r.date, locale),
    },
    { key: 'route', label: t('travel.col.route'), prose: true, cell: route },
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

/** The month's trips, oldest first, with the total as the footer; the person's own rows carry Change and Remove. */
export function TripsTable({
  claim,
  actions,
  remark = false,
}: {
  claim: TravelClaim;
  actions?: (trip: TravelTrip) => ReactNode;
  /** The person's remark as part of the table's sub line (a signer's page), never loose between two cards. */
  remark?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const month = monthLabel(claim.month, i18n.language === 'gu' ? 'gu-IN' : 'en-IN');
  const columns = useTripColumns();
  const { totals } = claim;
  const amount = inr(totals.amountPaise);
  return (
    <DataTable
      rows={claim.trips}
      rowKey={(r) => r.id}
      columns={columns}
      filters={[]}
      text={(r) => `${r.from} ${r.to} ${r.note ?? ''}`}
      {...(actions ? { action: actions } : {})}
      {...(claim.trips.length === 0
        ? {}
        : {
            total: [t('travel.total'), '', t('travel.kmTotal', { km: kmText(totals.km) }), amount],
          })}
      words={{
        title: t('travel.trips'),
        sub: [
          totals.trips > 0
            ? t('travel.summary', { count: totals.trips, km: kmText(totals.km), amount })
            : null,
          remark && claim.remark ? t('travel.remarkLine', { remark: claim.remark }) : null,
        ]
          .filter(Boolean)
          .join(' · '),
        search: t('travel.trips'),
        showing: t('v2p.showing'),
        noResults: t('travel.none'),
        empty: t(claim.canEdit ? 'travel.emptyLog' : 'travel.emptyRead', { month }),
      }}
    />
  );
}

const when = (iso: string, locale: string) =>
  new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Where the month stands, as its status tag and one quiet line beside the month (1 Jan polish: "Not sent" took a whole
 * card for one line). Sent back is a problem to act on, so it alone stays a red notice with the signer's reason.
 */
export function StateLine({ claim }: { claim: TravelClaim }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'gu' ? 'gu-IN' : 'en-IN';
  if (claim.status === 'refused') return <StatusTag status="refused" />;
  const line =
    claim.status === 'waiting'
      ? t('travel.state.waiting', {
          when: claim.sentAt ? when(claim.sentAt, locale) : '',
          who: waitsFor(t, claim.waitingRoles) ?? '',
        })
      : claim.status === 'approved'
        ? t('travel.state.approved')
        : t('travel.state.draft');
  return (
    <span className="v2-travel-state">
      <StatusTag status={claim.status} />
      <span className="v2-sub">{line}</span>
    </span>
  );
}

/** A month sent back: who sent it back and why, as a red notice above the trips (it is the one thing to act on). */
export function RefusedNotice({ claim }: { claim: TravelClaim }) {
  const { t } = useTranslation();
  if (claim.status !== 'refused' || !claim.refusal) return null;
  return (
    <Notice tone="loss" title={t('travel.status.refused')}>
      {claim.refusal.note
        ? t('travel.state.refused', { name: claim.refusal.byName, note: claim.refusal.note })
        : t('travel.state.refusedNoNote', { name: claim.refusal.byName })}
    </Notice>
  );
}

/** The sign-off steps of the claim, in order: who signs each, and who did and when. */
export function StepsCard({ claim }: { claim: TravelClaim }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'gu' ? 'gu-IN' : 'en-IN';
  if (claim.status === 'draft') return null;
  return (
    <section className="v2-card v2-pad v2-travel-steps" aria-label={t('travel.steps')}>
      <h2 className="v2-h3">{t('travel.steps')}</h2>
      <ol>
        {claim.steps.map((s) => (
          <li key={s.key} data-signed={s.signoff ? 'yes' : undefined}>
            <strong>{s.label}</strong>
            <span className="v2-sub">
              {s.signoff
                ? t('travel.step.signed', {
                    name: s.signoff.byName,
                    when: when(s.signoff.at, locale),
                  })
                : t('travel.step.waiting')}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Approve or send back the step the reader may sign, with an optional note (a reason is asked for a send-back). */
export function SignBar({
  pending,
  error,
  onSign,
}: {
  pending: boolean;
  error: unknown;
  onSign: (decision: 'approved' | 'refused', note: string) => void;
}) {
  const { t } = useTranslation();
  const [note, setNote] = useState('');
  return (
    <section className="v2-card v2-pad v2-travel-sign" aria-label={t('travel.approve')}>
      {error ? <ErrorNotice error={describeFailure(error)} /> : null}
      <div className="v2-travel-foot">
        <label className="v2-travel-field v2-travel-inline">
          <span>{t('travel.signNote')}</span>
          <input
            value={note}
            maxLength={200}
            placeholder={t('travel.refuseNote')}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <Button
          tier="ghost"
          disabled={pending || !note.trim()}
          onClick={() => onSign('refused', note)}
        >
          {t('travel.refuse')}
        </Button>
        <Button primary disabled={pending} onClick={() => onSign('approved', note)}>
          {t('travel.approve')}
        </Button>
      </div>
    </section>
  );
}
