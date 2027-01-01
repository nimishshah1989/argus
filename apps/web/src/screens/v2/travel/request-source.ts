import { useQuery } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { TravelRequestRow } from '@uptimo/shared';
import { getMe } from '../../../api.js';
import { holds } from '../../../data/index.js';
import type { RequestRow, RequestSource } from '../desk/requests/kinds.js';
import { useSign, useTravelRequests } from './api.js';
import { inr, kmText, monthLabel } from './model.js';
import { TRAVEL_PATH, travelClaimPath } from './paths.js';
import { waitsFor } from './who.js';

/** Where a new trip starts: the trip form, open. */
export const NEW_TRIP_PATH = `${TRAVEL_PATH}?new=1`;

/** A month's claim as a row of "My requests": the person's own opens their month, one to sign opens the claim. */
export function travelRow(t: TFunction, r: TravelRequestRow, own: boolean): RequestRow {
  // "Navya S approved · Tarak P approved", as leave's trail: the step label only repeated the verb.
  const signed = r.signoffs.map((s) =>
    t('travel.req.signed', {
      name: s.byName,
      decision: t(`travel.req.decision.${s.decision}`),
    }),
  );
  return {
    kind: 'travel',
    id: r.claimId,
    personName: r.name,
    title: t('travel.req.title', { month: monthLabel(r.month) }),
    detail: t('travel.req.detail', {
      count: r.trips,
      km: kmText(r.km),
      amount: inr(r.amountPaise),
    }),
    status: r.status,
    waitingOn: r.status === 'waiting' ? waitsFor(t, r.waitingRoles) : null,
    trail: signed.length ? signed.join(' · ') : null,
    note: r.remark,
    sortAt: r.sortAt,
    openTo: own ? `${TRAVEL_PATH}?month=${r.month}` : travelClaimPath(r.claimId),
    canSign: r.canSign,
    canCancel: false,
  };
}

/** A login that has travel: signed in as themselves, with a right to log or to see the team's claims. */
export const hasTravel = (user: { role: string; shared: boolean } | undefined): boolean =>
  user !== undefined &&
  !user.shared &&
  (holds(user.role, 'travel.log') || holds(user.role, 'travel.team'));

/** Travel claims as a kind of "My requests" (ADR 0420): one list with leave, started from one New request button. */
export function useTravelSource(): RequestSource {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe });
  const allowed = hasTravel(me.data?.user);
  const read = useTravelRequests(allowed);
  const sign = useSign();
  const data = read.data;
  return {
    kind: 'travel',
    label: t('requests.kind.travel'),
    hint: t('travel.req.hint'),
    mine: data ? data.mine.map((r) => travelRow(t, r, true)) : [],
    toSign: data ? data.toSign.map((r) => travelRow(t, r, false)) : [],
    // a login without a travel right has nothing here, and the page must not wait for it
    ready: data !== undefined || (me.data !== undefined && !allowed),
    failed: read.isError,
    canStart: data !== undefined && (data.canLog || data.canLogForOthers),
    sign: (id, decision) => sign.mutateAsync({ id, body: { decision } }),
    start: { href: NEW_TRIP_PATH },
  };
}
