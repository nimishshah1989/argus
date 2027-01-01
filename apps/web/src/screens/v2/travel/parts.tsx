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
  aside,
}: {
  month: string;
  thisMonth: string;
  onMonth: (month: string) => void;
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
}: {
  claim: TravelClaim;
  actions?: (trip: TravelTrip) => ReactNode;
}) {
  const { t } = useTranslation();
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
        sub: t('travel.summary', { count: totals.trips, km: kmText(totals.km), amount }),
        search: t('travel.trips'),
        showing: t('v2p.showing'),
        noResults: t('travel.none'),
      }}
    />
  );
}

const when = (iso: string, locale: string) =>
  new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });

/** Where the month stands, in one line: not sent, waiting for whom, approved, or sent back and why. */
export function StateNotice({ claim, action }: { claim: TravelClaim; action?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'gu' ? 'gu-IN' : 'en-IN';
  if (claim.status === 'refused' && claim.refusal)
    return (
      <Notice tone="loss" title={t('travel.status.refused')} action={action}>
        {claim.refusal.note
          ? t('travel.state.refused', { name: claim.refusal.byName, note: claim.refusal.note })
          : t('travel.state.refusedNoNote', { name: claim.refusal.byName })}
      </Notice>
    );
  if (claim.status === 'waiting')
    return (
      <Notice tone="plan" title={t('travel.status.waiting')} action={action}>
        {t('travel.state.waiting', {
          when: claim.sentAt ? when(claim.sentAt, locale) : '',
          who: waitsFor(t, claim.waitingRoles) ?? '',
        })}
      </Notice>
    );
  if (claim.status === 'approved')
    return (
      <Notice tone="neutral" icon="check" title={t('travel.status.approved')} action={action}>
        {t('travel.state.approved')}
      </Notice>
    );
  return (
    <Notice tone="neutral" title={t('travel.status.draft')} action={action}>
      {t('travel.state.draft')}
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
      <label className="v2-travel-field" data-wide>
        <span>{t('travel.signNote')}</span>
        <input
          value={note}
          maxLength={200}
          placeholder={t('travel.refuseNote')}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {error ? <ErrorNotice error={describeFailure(error)} /> : null}
      <div className="v2-travel-foot">
        <span className="v2-travel-spacer" />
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
