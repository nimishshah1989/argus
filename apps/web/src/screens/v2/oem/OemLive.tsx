import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { OemCause } from '@uptimo/shared/oem-cause';
import { putOemCause } from '../../../api.js';
import { ApiError, isOffline } from '../../../data/index.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import type { OemModel } from './model.js';
import { OemView } from './View.js';

/**
 * The live OEM page: saves a breakdown's cause through the server and asks for fresh figures. A refusal shows the
 * server's own words; offline, the save is not tried (it needs the server).
 */
export function OemLive(props: { model: OemModel; nav: NavItem[]; title: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const decide = async (ticketId: string, cause: OemCause): Promise<void> => {
    if (isOffline()) throw new Error(t('kit.form.needsConnection'));
    try {
      await putOemCause(ticketId, { cause });
    } catch (caught) {
      const said = caught instanceof ApiError && caught.message ? caught.message : undefined;
      throw new Error(said ?? t('v2m.oem.cause.refused'), { cause: caught });
    }
    await client.invalidateQueries({ queryKey: ['analytics-figures'] });
  };
  return <OemView {...props} onDecide={decide} />;
}
