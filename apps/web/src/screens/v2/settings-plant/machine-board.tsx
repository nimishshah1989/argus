import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { MachineReply } from '@uptimo/shared/plant-settings';
import { putMachineBoard } from '../../../api.js';
import { withSwitch } from './machine-production.js';

/**
 * S85: one machine can be kept off the live board (a spare, a machine waiting for scrap) beside the segment and group
 * switches. Saved at once through `PUT /machines/:id/live-board`; the row flips first and flips back when the save
 * fails. Its breakdowns still count everywhere else.
 */

const KEY = ['machines'] as const;

function useBoardSwitch(row: MachineReply) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (hidden: boolean) => putMachineBoard(row.id, hidden),
    onMutate: async (hidden) => {
      await client.cancelQueries({ queryKey: KEY });
      const before = client.getQueriesData({ queryKey: KEY });
      client.setQueriesData({ queryKey: KEY }, (data) =>
        withSwitch(data, row.id, hidden, 'hiddenFromBoard'),
      );
      return { before };
    },
    onError: (_error, _next, context) => {
      for (const [key, data] of context?.before ?? []) client.setQueryData(key, data);
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: KEY });
      void client.invalidateQueries({ queryKey: ['config'] });
    },
  });
}

/** The labelled switch, on when the machine shows on the live board. */
export function BoardSwitch({ row }: { row: MachineReply }) {
  const { t } = useTranslation();
  const save = useBoardSwitch(row);
  const shown = row.hiddenFromBoard !== true;
  return (
    <div className="v2-stack">
      <button
        type="button"
        role="switch"
        aria-checked={shown}
        aria-busy={save.isPending}
        aria-label={t('machineTree.board.switchFor', { name: row.code })}
        className="v2-switch"
        onClick={() => {
          if (!save.isPending) save.mutate(shown);
        }}
      >
        {shown ? t('machineTree.board.stateShown') : t('machineTree.board.stateHidden')}
        <span aria-hidden className="v2-switch-track" />
      </button>
      {save.isError ? (
        <p role="alert" className="v2-seg v2-seg-loss">
          {t('machineTree.board.error', { name: row.code })}
        </p>
      ) : null}
    </div>
  );
}
