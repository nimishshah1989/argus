import { useSearchParams } from 'react-router-dom';
import { plantZone } from '../../../offline/cache.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The plant's calendar day now, as YYYY-MM-DD: trips are dated in the plant's time, not the device's. */
export const plantToday = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: plantZone() }).format(now);

/** The month in the address (`?month=2026-12`), else this month as the server says it. */
export function useMonth(): [string | null, (month: string) => void] {
  const [params, setParams] = useSearchParams();
  const month = params.get('month');
  return [
    month && MONTH.test(month) ? month : null,
    (next) =>
      setParams(
        (p) => {
          p.set('month', next);
          return p;
        },
        { replace: true },
      ),
  ];
}

/** Whose month (`?person=`): someone a supervisor logs for, else the caller's own. */
export function usePerson(): [string | null, (person: string | null) => void] {
  const [params, setParams] = useSearchParams();
  const person = params.get('person');
  return [
    // a link with a broken person id opens the caller's own month instead of an error
    person && GUID.test(person) ? person : null,
    (next) =>
      setParams(
        (p) => {
          if (next) p.set('person', next);
          else p.delete('person');
          return p;
        },
        { replace: true },
      ),
  ];
}

/** The latest month the month bar may step to: this month, or the one shown when the clock is behind. */
export const thisMonthOf = (shown: string): string => {
  const now = plantToday().slice(0, 7);
  return now > shown ? now : shown;
};
