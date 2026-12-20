import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui/v2/button.js';
import { nameplateHtml, nameplateText } from './copy-nameplate.js';
import type { Fact } from './model.js';

const SHOWN_MS = 3000;
type State = 'idle' | 'copied' | 'failed';

/** Rich text where the browser allows it (a real table in the mail), plain text otherwise. */
async function copy(title: string, facts: readonly Fact[]): Promise<void> {
  const html = nameplateHtml(title, facts);
  const text = nameplateText(title, facts);
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    const item = new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' }),
    });
    await navigator.clipboard.write([item]);
    return;
  }
  await navigator.clipboard.writeText(text);
}

/** "Copy nameplate" under the nameplate (Bhaven's review row 42), with a short line saying it worked. */
export function CopyNameplate({ title, facts }: { title: string; facts: readonly Fact[] }) {
  const { t } = useTranslation();
  const [state, setState] = useState<State>('idle');
  const run = () => {
    copy(title, facts).then(
      () => setState('copied'),
      () => setState('failed'),
    );
    setTimeout(() => setState('idle'), SHOWN_MS);
  };
  return (
    <div className="v2-row v2-gap-8">
      <Button small onClick={run}>
        {t('review.machine.copyNameplate')}
      </Button>
      {state === 'idle' ? null : (
        <span className="v2-sub" role="status">
          {t(state === 'copied' ? 'review.machine.copied' : 'review.machine.copyFailed')}
        </span>
      )}
    </div>
  );
}
