import type { TravelRates, TravelRoute, TravelTripBody, TravelVehicle } from '@uptimo/shared';
import { tripAmountPaise } from '@uptimo/domain/travel';

/** The trip form as typed (strings, as inputs give them) and what it needs before Save. */
export interface TripDraft {
  date: string;
  from: string;
  to: string;
  times: string;
  kmEach: string;
  vehicle: TravelVehicle;
  note: string;
}

export const emptyDraft = (today: string, vehicle: TravelVehicle = 'two_wheeler'): TripDraft => ({
  date: today,
  from: '',
  to: '',
  times: '1',
  kmEach: '',
  vehicle,
  note: '',
});

/** A used route fills the places, the km and the vehicle; the date and times stay as typed. */
export const withRoute = (draft: TripDraft, route: TravelRoute): TripDraft => ({
  ...draft,
  from: route.from,
  to: route.to,
  kmEach: String(route.kmEach),
  vehicle: route.vehicle,
});

const number = (text: string): number => Number(text.trim().replace(',', '.'));

/** The body to send, or null while something is missing or out of range. */
export function draftBody(draft: TripDraft): TravelTripBody | null {
  const times = number(draft.times);
  // check the km as it will be sent (one decimal): 0.04 rounds to 0, which the server refuses
  const kmEach = Math.round(number(draft.kmEach) * 10) / 10;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return null;
  if (!draft.from.trim() || !draft.to.trim()) return null;
  if (!Number.isInteger(times) || times < 1 || times > 20) return null;
  if (!Number.isFinite(kmEach) || kmEach <= 0 || kmEach > 500) return null;
  return {
    date: draft.date,
    from: draft.from.trim(),
    to: draft.to.trim(),
    times,
    kmEach,
    vehicle: draft.vehicle,
    ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
  };
}

export const rateOf = (rates: TravelRates, vehicle: TravelVehicle): number | null =>
  vehicle === 'two_wheeler' ? rates.twoWheeler : rates.fourWheeler;

/** What the draft is worth at today's rate, in paise, as the form shows it before Save. */
export function draftAmount(draft: TripDraft, rates: TravelRates): number | null {
  const body = draftBody(draft);
  const rate = rateOf(rates, draft.vehicle);
  return body && rate !== null ? tripAmountPaise(body.times, body.kmEach, rate) : null;
}

const INR = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** `₹1,892.50` for 189250 paise. */
export const inr = (paise: number): string => `₹${INR.format(paise / 100)}`;

/** `12` or `4.5` km. */
export const kmText = (km: number): string => (Number.isInteger(km) ? String(km) : km.toFixed(1));

/** The month before or after `2026-12`. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const at = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** `December 2026`, in the reader's language. */
export const monthLabel = (month: string, locale = 'en-IN'): string =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** `Tue 2 Dec`. */
export const dayLabel = (day: string, locale = 'en-IN'): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/** A file name part from a person's name. */
export const fileSlug = (name: string): string =>
  name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'person';
