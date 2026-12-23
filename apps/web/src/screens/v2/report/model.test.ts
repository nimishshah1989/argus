import { describe, expect, it } from 'vitest';
import {
  canSend,
  deviceLabel,
  firstLine,
  fromPage,
  mineState,
  newReportKey,
  reportHref,
} from './model.js';

describe('the report page', () => {
  it('opens with the page the person was on, and only a page of this app', () => {
    expect(reportHref('/analytics/pm-dates', '?month=2026-12')).toBe(
      '/report?from=%2Fanalytics%2Fpm-dates%3Fmonth%3D2026-12',
    );
    expect(fromPage('/analytics/pm-dates?month=2026-12')).toBe('/analytics/pm-dates?month=2026-12');
    expect(fromPage('https://evil.example')).toBeNull();
    expect(fromPage('//evil.example')).toBeNull();
    expect(fromPage('/report?from=x')).toBeNull();
    expect(fromPage(null)).toBeNull();
  });

  it('names the browser, the system and the screen, nothing more', () => {
    const android =
      'Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
    expect(deviceLabel(android, 412, 915)).toBe('Chrome 131 on Android 14, 412×915');
    const iphone =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
    expect(deviceLabel(iphone, 390, 844)).toBe('Safari 18 on iOS 18, 390×844');
    const edge =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
    expect(deviceLabel(edge, 1440, 900)).toBe('Edge 131 on Windows, 1440×900');
    expect(deviceLabel('', 0, 0)).toBe('Browser');
  });

  it('makes a key the server takes, different each time', () => {
    const a = newReportKey();
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(newReportKey()).not.toBe(a);
  });

  it('sends only with a kind, a few words, a connection and nothing in flight', () => {
    const draft = { kind: 'bug' as const, text: 'It froze', shots: 0 };
    expect(canSend(draft, true, false)).toBe(true);
    expect(canSend({ ...draft, kind: null }, true, false)).toBe(false);
    expect(canSend({ ...draft, text: '  a ' }, true, false)).toBe(false);
    expect(canSend(draft, false, false)).toBe(false);
    expect(canSend(draft, true, true)).toBe(false);
  });

  it('lists a report by its first line and says whether the team has it', () => {
    expect(firstLine('One\ntwo')).toBe('One');
    expect(firstLine('x'.repeat(200)).length).toBe(120);
    expect(mineState({ state: 'sent', number: 12 })).toEqual({
      tone: 'gain',
      key: 'feedback.mine.sent',
      n: 12,
    });
    expect(mineState({ state: 'waiting', number: null })).toEqual({
      tone: 'plan',
      key: 'feedback.mine.waiting',
    });
  });
});
