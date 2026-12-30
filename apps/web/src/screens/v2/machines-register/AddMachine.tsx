import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getConfig, getMe, type Config, type Segment } from '../../../api.js';
import { holds, http } from '../../../data/index.js';
import { Button } from '../../../ui/v2/button.js';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import { Form } from '../../../ui/v2/form-sheet.js';
import { addMachineBody, addMachineFields, kindOf, listsFor } from './add-machine.js';
import { uploadFile } from '../machine-files/api.js';
import { saveWithPhotos, type PickedPhotos } from './add-machine-photos.js';
import { KindPicker } from './KindPicker.js';
import { PhotoPicks, shrinkPhoto } from './PhotoPicks.js';

const REREAD_MS = [3000, 8000];

const postMachine = (values: Record<string, string>, segmentId: string): Promise<{ id: string }> =>
  http('/api/v1/machines', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(addMachineBody(values, segmentId)),
  });

/** A photo shrunk and put in the machine's documents under its name. */
const uploadPhoto = async (machineId: string, file: File, name: string) =>
  uploadFile(machineId, await shrinkPhoto(file, name));

/**
 * Saving Add machine: the machine, then its picked photos (ADR 0410). A photo that does not go up keeps the form open
 * with the machine saved, so Save sends only that photo again.
 */
function useSaveMachine(segmentId: string, onSaved: () => void) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PickedPhotos>({});
  const [savedId, setSavedId] = useState<string | null>(null);
  const submit = async (values: Record<string, string>): Promise<boolean> => {
    setPending(true);
    setError(null);
    try {
      const out = await saveWithPhotos(
        { create: () => postMachine(values, segmentId), upload: uploadPhoto },
        { savedId, code: values.code ?? '', photos },
      );
      await client.invalidateQueries();
      // The register's figures are worked out again a few seconds after a change: read once more when they are.
      for (const wait of REREAD_MS) setTimeout(() => void client.invalidateQueries(), wait);
      if (out.failed.length === 0) {
        onSaved();
        return true;
      }
      setSavedId(out.id);
      setPhotos(Object.fromEntries(out.failed.map((slot) => [slot, photos[slot]])));
      setError(t('review.addMachine.photo.failed', { reason: out.reason ?? '' }));
      return false;
    } catch (failure) {
      setError(t('review.addMachine.failed', { reason: (failure as Error).message }));
      return false;
    } finally {
      setPending(false);
    }
  };
  return { submit, pending, error, photos, setPhotos, savedId };
}

/**
 * Step two: one kind's form, with an optional machine photo and nameplate photo under its fields (ADR 0410); saving
 * adds the machine and its photos, re-reads the register and closes; "Pick another kind" goes back.
 */
export function KindForm({
  segment,
  config,
  onSaved,
  onBack,
}: {
  segment: Segment;
  config: Config | undefined;
  onSaved: () => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const { submit, pending, error, photos, setPhotos, savedId } = useSaveMachine(
    segment.id,
    onSaved,
  );
  return (
    <Form
      open
      // "Pick another kind" (and the close after a save) returns to the kinds; the page's Back closes.
      onOpenChange={(next) => (next ? undefined : savedId ? onSaved() : onBack())}
      title={t('review.addMachine.titleOf', { kind: segment.name })}
      description={t('review.addMachine.sub')}
      submitLabel={savedId ? t('review.addMachine.photo.retry') : t('review.addMachine.save')}
      fields={addMachineFields(
        t,
        kindOf(segment.code),
        listsFor(config ?? { machines: [], lists: {} }, segment.id),
      )}
      extra={<PhotoPicks photos={photos} disabled={pending} onChange={setPhotos} />}
      offlineAllowed={false}
      pending={pending}
      error={error}
      onSubmit={submit}
      backLabel={savedId ? t('review.addMachine.photo.skip') : t('review.addMachine.back')}
    />
  );
}

/** The address Settings > Machines opens Add machine with: the Machines register, its Add machine already open. */
const ADD = 'machine';
export const ADD_MACHINE_HREF = `/analytics/machines?add=${ADD}`;

/** Closing Add machine takes `?add=machine` off the address, so Back or a reload does not open it again. */
function dropAddParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('add')) return;
  url.searchParams.delete('add');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}

/**
 * Add machine on the Machines register (Bhaven's review row 36): a primary button in the page's action slot for the
 * plant head and the admin (who keep the machine list), opening, as a full page, the old platform's picker of the kind
 * of machine (row 36, 22 Dec) and then that kind's form. The new machine is in the register, its tiles and its
 * category counts as soon as the page reads again.
 */
export function useAddMachine(): { button: ReactNode; drawer: DrawerSpec | null } {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig }).data;
  const segments = [...(config?.segments ?? [])].sort((a, b) => a.sort - b.sort);
  // Settings > Machines sends Add machine here (`?add=machine`), so the plant keeps one Add machine form (22 Dec sweep).
  const [open, setOpen] = useState(
    () => new URLSearchParams(window.location.search).get('add') === ADD,
  );
  const [segmentId, setSegmentId] = useState<string | null>(null);
  if (!holds(role, 'settings.lists')) return { button: null, drawer: null };
  const close = () => {
    setOpen(false);
    setSegmentId(null);
    dropAddParam();
  };
  const segment = segments.find((x) => x.id === segmentId);
  return {
    button: (
      <Button primary small onClick={() => setOpen(true)}>
        {t('review.addMachine.button')}
      </Button>
    ),
    drawer: open
      ? {
          label: segment
            ? t('review.addMachine.titleOf', { kind: segment.name })
            : t('review.addMachine.title'),
          onClose: close,
          content: segment ? (
            <KindForm
              segment={segment}
              config={config}
              onSaved={close}
              onBack={() => setSegmentId(null)}
            />
          ) : (
            <KindPicker segments={segments} onPick={setSegmentId} />
          ),
        }
      : null,
  };
}
