import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import { compareTakeaways } from './adapter.js';

/**
 * Demo check, 23 Dec: "2 of 7 make up 67% of the total" sat over 8 rows (the rows list both machines' causes, the note
 * counts only the worse one's). The note now says whose causes and hours it counts.
 */
const t = (key: string, values?: Record<string, unknown>) =>
  ((en as unknown as Record<string, string>)[key] ?? key).replace(
    /\{\{(\w+)\}\}/g,
    (_, k: string) => String(values?.[k] ?? ''),
  );

describe('Compare note on the causes', () => {
  it('names the machine whose causes and hours it counts', () => {
    const causes = [18.5, 23, 9, 4, 1, 0.5, 0.1].map((value, i) => ({
      name: `C${i}`,
      value,
      shown: `${value} h`,
    }));
    const { differences } = compareTakeaways({ causes, series: [], worse: 'HC-02' }, t);
    expect(differences?.text).toBe('2 of HC-02’s 7 causes make up 74% of its hours.');
  });
});
