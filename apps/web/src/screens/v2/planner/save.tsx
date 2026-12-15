import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Notice } from '../../../ui/v2/notice.js';
import { BOARD_KEY } from './api.js';

/** One save on a settings form: what went wrong in the server's words, or "Saved", and the board read again. */
export function useSave() {
  const client = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const run = async (work: () => Promise<unknown>): Promise<boolean> => {
    setProblem(null);
    setSaved(false);
    try {
      await work();
      await client.invalidateQueries({ queryKey: BOARD_KEY });
      setSaved(true);
      return true;
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
      return false;
    }
  };
  return { problem, saved, run };
}

export function Outcome({ state }: { state: ReturnType<typeof useSave> }) {
  const { t } = useTranslation();
  if (state.problem) return <Notice tone="loss" title={state.problem} />;
  return state.saved ? <p role="status">{t('planner.saved')}</p> : null;
}
