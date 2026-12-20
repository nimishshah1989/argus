import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getConfig, getMe } from '../../../api.js';
import { http } from '../../../data/index.js';
import { holds } from '../../../data/viewer.js';
import { Button } from '../../../ui/v2/button.js';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import { Form } from '../../../ui/v2/form-sheet.js';
import { addMachineBody, addMachineFields } from './add-machine.js';

const REREAD_MS = [3000, 8000];

const postMachine = (values: Record<string, string>) =>
  http('/api/v1/machines', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(addMachineBody(values)),
  });

/**
 * Add machine on the Machines register (Bhaven's review row 36): a primary button in the page's action slot for the
 * plant head and the admin (who keep the machine list), opening the old platform's machine form as a full page.
 * The new machine is in the register, its tiles and its category counts as soon as the page reads again.
 */
export function useAddMachine(): { button: ReactNode; drawer: DrawerSpec | null } {
  const { t } = useTranslation();
  const client = useQueryClient();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const segments = useQuery({ queryKey: ['config'], queryFn: getConfig }).data?.segments ?? [];
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!holds(role, 'settings.lists')) return { button: null, drawer: null };
  const close = () => {
    setOpen(false);
    setError(null);
  };
  const submit = async (values: Record<string, string>): Promise<boolean> => {
    setPending(true);
    setError(null);
    try {
      await postMachine(values);
      await client.invalidateQueries();
      // The register's figures are worked out again a few seconds after a change: read once more when they are.
      for (const wait of REREAD_MS) setTimeout(() => void client.invalidateQueries(), wait);
      return true;
    } catch (failure) {
      setError(t('review.addMachine.failed', { reason: (failure as Error).message }));
      return false;
    } finally {
      setPending(false);
    }
  };
  const title = t('review.addMachine.title');
  return {
    button: (
      <Button primary small onClick={() => setOpen(true)}>
        {t('review.addMachine.button')}
      </Button>
    ),
    drawer: open
      ? {
          label: title,
          onClose: close,
          content: (
            <Form
              open
              onOpenChange={(next) => (next ? setOpen(true) : close())}
              title={title}
              description={t('review.addMachine.sub')}
              submitLabel={t('review.addMachine.save')}
              fields={addMachineFields(t, segments)}
              offlineAllowed={false}
              pending={pending}
              error={error}
              onSubmit={submit}
            />
          ),
        }
      : null,
  };
}
