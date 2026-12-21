// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { gu } from '@uptimo/shared/i18n/gu';

const getConfig = vi.fn(() => Promise.resolve({ language: 'gu', i18nOverrides: {} }));
vi.mock('../api.js', () => ({ getToken: () => 'token', getConfig }));

const {
  default: i18n,
  applyConfigLanguage,
  applyOverrides,
  setLanguage,
} = await import('./index.js');

/** Speed (21 Dec): the Gujarati catalogue is fetched the first time it is shown, never at a page start. */
describe('Gujarati is loaded on first use', () => {
  it('starts with English only, and with Gujarati off reads no /config at start', async () => {
    expect(i18n.hasResourceBundle('gu', 'translation')).toBe(false);
    applyConfigLanguage();
    await vi.waitFor(() => expect(i18n.language).toBe('en'));
    expect(getConfig).not.toHaveBeenCalled();
  });

  it('fetches it when Gujarati is shown, with the overrides applied before it arrived', async () => {
    applyOverrides({ 'plant.menu.machines': 'મશીનો' });
    await setLanguage('gu');
    expect(i18n.t('floor.title')).toBe(gu['floor.title']);
    expect(i18n.t('plant.menu.machines')).toBe('મશીનો');
    applyOverrides({});
    await setLanguage('en');
  });
});
