import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { modelKey, type MachineModelPage } from '@uptimo/shared/machine-specs';
import { uploadFile } from '../machine-files/api.js';
import { getModel, saveModel } from '../capacity/api.js';
import { askLookup, askPlate, createMachine, patchMachine } from './api.js';
import { modelBody, platePatch, type PlateRow, type WebRow } from './model.js';
import { shrinkPhoto } from './shrink.js';
import type { PhotosPicked } from './PhotosStep.js';

/** Where the person is: the kind to pick (new machine), the photos, the plate's values, the values online, done. */
export type Flow =
  | { step: 'kind' }
  | { step: 'photos'; segmentId: string | null }
  | { step: 'plate'; plate: File | null; fileId: string | null; off: string | null }
  | { step: 'online'; page: MachineModelPage | null; make: string | null }
  | { step: 'done' };

/** What was saved, for the last step's words. */
export interface Saved {
  plate: number;
  online: number;
  model: string | null;
  photos: boolean;
}

export interface Machine {
  id: string;
  code: string;
  make: string | null;
  model: string | null;
  segmentId: string | null;
}

type Fail = (reason: string) => string;
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const NOTHING: Saved = { plate: 0, online: 0, model: null, photos: false };

interface Ctx {
  machine: Machine | null;
  setMachine: (m: Machine) => void;
  setFlow: (flow: Flow) => void;
  setSaved: (change: (s: Saved) => Saved) => void;
  lookupOn: boolean;
}

/** Step 1: the machine (a new one is made), its photo, the plate photo; then the plate is sent to be read. */
async function sendPhotos(ctx: Ctx, picked: PhotosPicked, segmentId: string | null) {
  const m = ctx.machine ?? (await newMachine(picked, segmentId!));
  ctx.setMachine(m);
  if (picked.machinePhoto) await uploadFile(m.id, await shrinkPhoto(picked.machinePhoto));
  const plate = picked.platePhoto ? await shrinkPhoto(picked.platePhoto) : null;
  const fileId = plate ? (await uploadFile(m.id, plate)).file.id : null;
  const photos = Boolean(picked.machinePhoto || plate);
  ctx.setSaved((s) => ({ ...s, photos: s.photos || photos }));
  // Reading refused (off for this company, or the photo too large): the values are typed instead, with the reason.
  const off = fileId
    ? await askPlate(m.id, fileId).then(
        () => null,
        (e: unknown) => reasonOf(e),
      )
    : null;
  ctx.setFlow({ step: 'plate', plate, fileId, off });
}

/** Step 2: the ticked plate values on the machine; then its model is looked up, when the lookup is on. */
async function savePlate(ctx: Ctx, rows: PlateRow[], bad: (fields: string[]) => string) {
  const { patch, bad: wrong } = platePatch(rows);
  if (wrong.length > 0) throw new Error(bad(wrong));
  const m = ctx.machine!;
  const count = Object.keys(patch).length;
  const after = count > 0 ? await patchMachine(m.id, patch) : null;
  const next: Machine = after ? { ...m, make: after.make ?? null, model: after.model ?? null } : m;
  ctx.setMachine(next);
  ctx.setSaved((s) => ({ ...s, plate: count }));
  if (!ctx.lookupOn || !next.model?.trim()) return ctx.setFlow({ step: 'done' });
  await askLookup(next.id);
  const page = await getModel(modelKey(next.model)).catch(() => null);
  ctx.setFlow({ step: 'online', page, make: next.make });
}

/** Step 3: the ticked online values on the model's specs, each with its page. */
async function saveOnline(
  ctx: Ctx,
  rows: WebRow[],
  page: MachineModelPage | null,
  make: string | null,
) {
  const key = modelKey(ctx.machine!.model);
  const { body, bad } = modelBody(rows, page ?? (await getModel(key)), make);
  if (bad.length > 0) throw new Error(bad.join(', '));
  if (body) await saveModel(key, body);
  const online = body ? Object.keys(body.specs).length : 0;
  ctx.setSaved((s) => ({ ...s, online, model: body?.name ?? null }));
  ctx.setFlow({ step: 'done' });
}

/**
 * The steps' actions. Each saves what the person approved before moving on, so a phone that loses signal mid-way
 * keeps every step already done: the machine and its photos after step 1, the plate's values after step 2.
 */
export function useFlow(start: { machine: Machine | null; lookupOn: boolean; failed: Fail }) {
  const client = useQueryClient();
  const first: Flow = start.machine ? { step: 'photos', segmentId: null } : { step: 'kind' };
  const [flow, setFlow] = useState<Flow>(first);
  const [machine, setMachine] = useState<Machine | null>(start.machine);
  const [saved, setSaved] = useState<Saved>(NOTHING);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ctx: Ctx = { machine, setMachine, setFlow, setSaved, lookupOn: start.lookupOn };
  const run = async (work: (ctx: Ctx) => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work(ctx);
      await client.invalidateQueries();
    } catch (failure) {
      setError(start.failed(reasonOf(failure)));
    } finally {
      setBusy(false);
    }
  };
  const again = () => {
    setFlow({ step: 'photos', segmentId: machine?.segmentId ?? null });
    setMachine(null);
    setSaved(NOTHING);
    setError(null);
  };
  return {
    flow,
    setFlow,
    machine,
    saved,
    busy,
    error,
    again,
    sendPhotos: (picked: PhotosPicked, segmentId: string | null) =>
      run((c) => sendPhotos(c, picked, segmentId)),
    savePlate: (rows: PlateRow[], bad: (fields: string[]) => string) =>
      run((c) => savePlate(c, rows, bad)),
    saveOnline: (rows: WebRow[], page: MachineModelPage | null, make: string | null) =>
      run((c) => saveOnline(c, rows, page, make)),
  };
}

async function newMachine(picked: PhotosPicked, segmentId: string): Promise<Machine> {
  const made = await createMachine({
    segmentId,
    code: picked.code,
    ...(picked.type ? { category: picked.type } : {}),
  });
  return { id: made.id, code: made.code, make: null, model: null, segmentId };
}
