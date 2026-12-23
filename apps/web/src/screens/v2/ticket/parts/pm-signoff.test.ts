// @vitest-environment node
// ADR 0276 rules 5 and 6 (step c): a filed PM report shows its three places on the form, who signed each and when,
// what is still to sign, and a button only for a place this login may sign. Made-up people.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import '../../../../i18n/index.js';
import type { PmSignoffs, PmSignSlot } from '@uptimo/shared/pm-signoff';
import { PmSignoffCard } from './PmSignoff.js';

const AT = '2026-12-22T06:30:00.000Z';
const SIGNER = {
  personId: '00000000-0000-4000-8000-000000000001',
  name: 'Made-up Supervisor',
  at: AT,
};

function card(signoffs: PmSignoffs | undefined, signable: PmSignSlot[]): string {
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(PmSignoffCard, {
        ticketId: 't1',
        signoffs,
        signable,
        timeZone: 'Asia/Kolkata',
      }),
    ),
  );
}

describe('the PM report sign-off card', () => {
  it('names every place still to sign and offers only the places this login may sign', () => {
    const html = card({}, ['maintenance', 'review']);
    expect(html).toContain('Still to sign: maintenance, production handover, review');
    expect(html).toContain('Sign as maintenance');
    expect(html).toContain('Review');
    expect(html).not.toContain('Take the machine back');
    expect(html.match(/Not signed yet/g)).toHaveLength(3);
  });

  it('shows who signed, when in the plant time, with their remarks, and says when all have signed', () => {
    const signed = { ...SIGNER, remarks: 'Way covers worn' };
    const html = card({ maintenance: SIGNER, production: SIGNER, review: signed }, []);
    expect(html).toContain('Signed, handed over and reviewed');
    expect(html).toContain('Made-up Supervisor');
    expect(html).toContain('12:00');
    expect(html).toContain('Way covers worn');
    expect(html).not.toContain('Not signed yet');
  });

  it('says in one quiet line that a report filed before sign-off has no signatures here', () => {
    const html = card(undefined, []);
    expect(html).toContain('Filed before sign-off was in the app');
    expect(html).not.toContain('Not signed yet');
    expect(html).not.toContain('Still to sign');
  });
});
