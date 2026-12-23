import { describe, expect, it } from 'vitest';
import { feedbackConfigFromEnv } from './config.js';
import { issueBody, issueLabels, issueTitle, quietText, retryAfterMs, shotPath } from './issue.js';

describe('the issue a report becomes', () => {
  it('takes its title from the first line, cut at a word', () => {
    expect(issueTitle('change', 'Show hours, not minutes\nmore words')).toBe(
      '[Change] Show hours, not minutes',
    );
    const long = `${'word '.repeat(30)}end`;
    const title = issueTitle('feature', long);
    expect(title.startsWith('[New idea] word')).toBe(true);
    expect(title.endsWith('…')).toBe(true);
    expect(title.length).toBeLessThanOrEqual(90 + '[New idea] '.length + 1);
  });

  it('pings nobody', () => {
    expect(quietText('ask @bhaven and a@b.com')).toBe('ask @\u200bbhaven and a@\u200bb.com');
  });

  it('keeps table cells on one line and the reference hidden in the body', () => {
    const body = issueBody({
      id: '6f1c2b0a-0000-4000-8000-000000000001',
      kind: 'bug',
      description: 'line one\nline two',
      page: '/x|y',
      device: 'Safari\non iPhone',
      appVersion: '0123456789abcdef0123',
      role: 'supervisor',
      reporterName: 'Test Person',
      plant: 'Acme',
      environment: 'demo',
      createdAt: new Date('2026-12-22T17:00:00Z'),
      timeZone: 'Asia/Kolkata',
      shots: [],
    });
    expect(body).toContain('> line one\n> line two');
    expect(body).toContain('| Page | /x y |');
    expect(body).toContain('| Device | Safari on iPhone |');
    expect(body).toContain('| App version | 0123456789ab |');
    expect(body).toContain('<!-- uptimo-report:6f1c2b0a-0000-4000-8000-000000000001 -->');
    expect(body).not.toContain('### Pictures');
  });

  it('labels by kind and install', () => {
    expect(issueLabels('feature', 'Staging')).toEqual(['enhancement', 'from the app', 'staging']);
  });

  it('files pictures by month and report', () => {
    expect(shotPath('abc', new Date('2026-12-31T23:00:00Z'), 2, 'image/webp')).toBe(
      'reports/2026-12/abc/2.webp',
    );
  });

  it('waits longer after each failure, never past six hours', () => {
    expect(retryAfterMs(1)).toBe(2 * 60_000);
    expect(retryAfterMs(3)).toBe(8 * 60_000);
    expect(retryAfterMs(40)).toBe(360 * 60_000);
  });
});

describe('the server settings', () => {
  it('reads owner/name and refuses anything else', () => {
    expect(
      feedbackConfigFromEnv({ GITHUB_REPORTS_REPO: 'acme/reports', GITHUB_REPORTS_TOKEN: 't' }),
    ).toMatchObject({
      repo: { owner: 'acme', name: 'reports' },
      token: 't',
    });
    expect(feedbackConfigFromEnv({})).toMatchObject({
      repo: null,
      token: null,
      environment: 'development',
    });
    expect(() =>
      feedbackConfigFromEnv({ GITHUB_REPORTS_REPO: 'https://github.com/acme/reports' }),
    ).toThrow(/owner\/name/);
  });
});
