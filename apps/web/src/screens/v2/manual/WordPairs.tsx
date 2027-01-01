import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Notice } from '../../../ui/v2/notice.js';
import { Button } from '../../../ui/v2/button.js';
import { Panel } from '../../../ui/v2/panel.js';
import { saveWords } from './api.js';
import { pairsToWords, wordsToPairs, type Pair } from './words-model.js';

/** The plant's words for one manual (ADR 0166): the manual's word beside the word the team uses. */
export function WordPairs({ id, words }: { id: string; words: Record<string, string> }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [pairs, setPairs] = useState<Pair[]>(() => {
    const known = wordsToPairs(words);
    return known.length > 0 ? known : [{ manual: '', ours: '' }];
  });
  // Save is on only once the whole pairs differ from what is saved.
  const changed = !sameWords(pairsToWords(pairs), pairsToWords(wordsToPairs(words)));
  const save = useMutation({
    mutationFn: () => saveWords(id, pairsToWords(pairs)),
    onSuccess: (m) => client.setQueryData(['manual', id], m),
  });
  const set = (i: number, side: 'manual' | 'ours', value: string) =>
    setPairs(pairs.map((p, j) => (j === i ? { ...p, [side]: value } : p)));
  return (
    <Panel title={t('manual.admin.words')} sub={t('manual.admin.wordsLead')}>
      <div className="v2-stack">
        {pairs.map((p, i) => (
          <div key={i} className="v2-row v2-gap-6 v2-manual-pair">
            <input
              aria-label={t('manual.admin.manualWord')}
              placeholder={t('manual.admin.manualWord')}
              value={p.manual}
              onChange={(e) => set(i, 'manual', e.target.value)}
            />
            <input
              aria-label={t('manual.admin.ourWord')}
              placeholder={t('manual.admin.ourWord')}
              value={p.ours}
              onChange={(e) => set(i, 'ours', e.target.value)}
            />
            <Button small onClick={() => setPairs(pairs.filter((_, j) => j !== i))}>
              {t('manual.admin.remove')}
            </Button>
          </div>
        ))}
        <div className="v2-row v2-gap-6">
          <Button small onClick={() => setPairs([...pairs, { manual: '', ours: '' }])}>
            {t('manual.admin.add')}
          </Button>
          <Button
            small
            tier="secondary"
            disabled={!changed || save.isPending}
            onClick={() => save.mutate()}
          >
            {t('manual.admin.saveWords')}
          </Button>
          {save.isSuccess ? <span className="v2-sub">{t('manual.admin.saved')}</span> : null}
          {save.isError ? <Notice tone="loss" title={t('manual.admin.saveFailed')} /> : null}
        </div>
      </div>
    </Panel>
  );
}

/** The same pairs, in any order (the server may return them in another key order). */
function sameWords(a: Record<string, string>, b: Record<string, string>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => b[k] === a[k]);
}
