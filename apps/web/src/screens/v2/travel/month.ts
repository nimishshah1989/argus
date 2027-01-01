import { useSearchParams } from 'react-router-dom';

/** The month in the address (`?month=2026-12`), else this month as the server says it. */
export function useMonth(): [string | null, (month: string) => void] {
  const [params, setParams] = useSearchParams();
  const month = params.get('month');
  return [
    month && /^\d{4}-\d{2}$/.test(month) ? month : null,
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
  return [
    params.get('person'),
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
  const now = new Date().toISOString().slice(0, 7);
  return now > shown ? now : shown;
};
