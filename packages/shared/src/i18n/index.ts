/**
 * The catalogues. `en.ts` and `gu.ts` are also their own entry points (`@uptimo/shared/i18n/en`, `.../gu`), so the web
 * app can start with English alone and fetch the Gujarati only when it is switched on.
 */
export * from './en.js';
export * from './gu.js';
export * from './overrides.js';
