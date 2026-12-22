import i18n from 'i18next';

/**
 * How a ticket's reference reads on screen. A PM is worked without a number and takes its `PM-` number when its
 * report is handed over (ADR 0276); until then its stored reference (`PMD-`) is never shown. One rule for every page.
 */
export const isUnnumberedPm = (ref: string): boolean => ref.startsWith('PMD-');

export const shownRef = (ref: string): string =>
  isUnnumberedPm(ref) ? (i18n.t('pm.unnumbered') as string) : ref;
