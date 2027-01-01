/** "Fri 1 Jan" for a plant day (YYYY-MM-DD); the day is the plant's, so it is read at noon UTC and never shifts. */
export function formatShortDate(day: string, language = 'en'): string {
  const locale = language.startsWith('gu') ? 'gu-IN' : 'en-IN';
  const parts = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).formatToParts(new Date(`${day}T12:00:00Z`));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')}`;
}
