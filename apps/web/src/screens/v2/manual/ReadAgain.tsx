import type { ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { Manual } from '@uptimo/shared/manuals';
import { Button } from '../../../ui/v2/button.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { readAgain } from './api.js';
import { readAgainOffered } from './settings-model.js';

/**
 * "Read again" on a manual's page (ADR 0473): its pages go through the latest reader once more, keeping the plant's
 * words, checked pages, hidden rows and checked repair cards. Mechanics keep the manual meanwhile.
 */
export function ReadAgain({ manual }: { manual: Manual }): ReactNode {
  const { t } = useTranslation();
  const client = useQueryClient();
  const start = useMutation({
    mutationFn: () => readAgain(manual.id),
    onSuccess: (m) => client.setQueryData(['manual', manual.id], m),
  });
  if (manual.status !== 'ready' || manual.replaced) return null;
  return (
    <Panel title={t('manual.admin.readAgain')} sub={t('manual.admin.readAgainLead')}>
      {manual.readingAgain ? (
        <Notice tone="neutral" title={t('manual.admin.readingAgain')} />
      ) : null}
      {start.isError ? <Notice tone="loss" title={start.error.message} /> : null}
      {readAgainOffered(manual) ? (
        <div className="v2-row v2-gap-6">
          <Button tier="secondary" disabled={start.isPending} onClick={() => start.mutate()}>
            {t('manual.admin.readAgain')}
          </Button>
        </div>
      ) : null}
    </Panel>
  );
}
