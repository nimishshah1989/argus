/**
 * Photos on Add machine (Nimish, 30 Dec, ADR 0410): a picture of the machine and a picture of its nameplate, both
 * optional, saved with the machine in its documents. Nothing reads them and nothing is filled in from them.
 */
export type PhotoSlot = 'machine' | 'plate';
export const PHOTO_SLOTS: readonly PhotoSlot[] = ['machine', 'plate'];

export type PickedPhotos = Partial<Record<PhotoSlot, File | null>>;

/** The long side a photo is shrunk to before it goes up: a nameplate stays legible, a phone photo stays small. */
export const PHOTO_LONG_SIDE = 2000;

/** The size a photo is drawn at so its long side is at most `PHOTO_LONG_SIDE`; a smaller photo keeps its size. */
export function shrunkSize(width: number, height: number): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= PHOTO_LONG_SIDE) return { width, height };
  const scale = PHOTO_LONG_SIDE / long;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

const SLOT_WORDS: Record<PhotoSlot, string> = { machine: 'machine photo', plate: 'nameplate' };

/** The name a photo is kept under in the machine's documents, so the list says what each one is: "VMC-01 nameplate". */
export function photoName(slot: PhotoSlot, code: string): string {
  const id = code.trim().replace(/[\\/:*?"<>|]+/g, '-');
  return id ? `${id} ${SLOT_WORDS[slot]}` : SLOT_WORDS[slot];
}

export interface SaveSteps {
  /** Adds the machine; returns its id. */
  create: () => Promise<{ id: string }>;
  /** Puts one photo on the machine under the given name (without extension). */
  upload: (machineId: string, file: File, name: string) => Promise<unknown>;
}

export interface SaveResult {
  id: string;
  /** Photos that did not go up, still to send; the machine itself is saved. */
  failed: PhotoSlot[];
  reason: string | null;
}

/**
 * Save: the machine first (only once: a machine already saved by an earlier try is not added again), then each picked
 * photo. A photo that fails does not undo the machine; it is reported so Save can send just that photo again.
 */
export async function saveWithPhotos(
  steps: SaveSteps,
  state: { savedId: string | null; code: string; photos: PickedPhotos },
): Promise<SaveResult> {
  const id = state.savedId ?? (await steps.create()).id;
  const failed: PhotoSlot[] = [];
  let reason: string | null = null;
  for (const slot of PHOTO_SLOTS) {
    const file = state.photos[slot];
    if (!file) continue;
    try {
      await steps.upload(id, file, photoName(slot, state.code));
    } catch (error) {
      failed.push(slot);
      reason ??= error instanceof Error ? error.message : String(error);
    }
  }
  return { id, failed, reason };
}
