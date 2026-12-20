import type { MachineFile, MachineFilesReply } from '@uptimo/shared';
import { blobOf, downloadFile, http } from '../../../data/index.js';

/** Documents on a machine (Bhaven's review row 84, ADR 0222). */
const base = (machineId: string) => `/api/v1/machines/${encodeURIComponent(machineId)}/files`;
const one = (machineId: string, fileId: string) =>
  `${base(machineId)}/${encodeURIComponent(fileId)}`;

export const filesKey = (machineId: string) => ['machine-files', machineId] as const;

export const listFiles = (machineId: string): Promise<MachineFilesReply> => http(base(machineId));

/** A file goes up as raw bytes with its name; the server reads what it is from its first bytes. */
export const uploadFile = (machineId: string, file: File): Promise<{ file: MachineFile }> =>
  http(base(machineId), {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(file.name),
    },
    body: file,
  });

export const removeFile = (machineId: string, fileId: string): Promise<{ file: MachineFile }> =>
  http(`${one(machineId, fileId)}/remove`, { method: 'POST' });

export const saveFile = (machineId: string, file: MachineFile): Promise<void> =>
  downloadFile(one(machineId, file.id), file.name);

/**
 * Opens a file in a new tab (a phone shows a PDF or photo in its own viewer). The tab is opened before the bytes
 * arrive, so a phone's pop-up blocker lets it through; if it is blocked anyway the file is saved instead.
 */
export async function openFile(machineId: string, file: MachineFile): Promise<void> {
  const tab = window.open('', '_blank');
  const url = URL.createObjectURL(await blobOf(one(machineId, file.id)));
  if (tab) tab.location.href = url;
  else await saveFile(machineId, file);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
