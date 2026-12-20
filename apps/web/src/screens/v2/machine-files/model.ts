import type { MachineFile, MachineFilesReply } from '@uptimo/shared';
import type { Translate } from '../figures/read.js';
import type { Cell, TableModel } from '../figures/table.js';
import { tableWords, type CommonWords } from '../figures/words.js';

/** The documents table of a machine page (Bhaven's review row 84): name, type, size, date, who, and its buttons. */
export const OPEN = 'open:';
export const SAVE = 'save:';
export const REMOVE = 'remove:';
export const CONFIRM = 'confirm:';

const TYPES: Readonly<Record<string, string>> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'word',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'excel',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'powerpoint',
  'application/x-ole-storage': 'office',
  'image/jpeg': 'photo',
  'image/png': 'photo',
  'image/webp': 'photo',
};

/** A size as people read it: KB under a megabyte, MB with one decimal above. */
export function sizeOf(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(Math.round((bytes / (1024 * 1024)) * 10) / 10).toFixed(1)} MB`;
}

const text = (value: string): Cell => ({ text: value, sort: value });

export function typeOf(file: MachineFile, t: Translate): string {
  return t(`review.files.type.${TYPES[file.type] ?? 'other'}`);
}

/** `asking` is the file whose Remove was pressed once: its button asks to confirm. */
export function filesTable(
  reply: MachineFilesReply,
  ctx: { t: Translate; c: CommonWords; day: (iso: string) => string; asking: string | null },
): TableModel {
  const { t } = ctx;
  const cols = [
    'name',
    'type',
    'size',
    'added',
    'by',
    'save',
    ...(reply.may.remove ? ['remove'] : []),
  ];
  const rows = reply.files.map((file) => [
    { ...text(file.name), action: `${OPEN}${file.id}` },
    text(typeOf(file, t)),
    { text: sizeOf(file.size), sort: file.size },
    { text: ctx.day(file.createdAt), sort: file.createdAt },
    text(file.uploadedBy ?? t('review.files.unknown')),
    { text: t('review.files.download'), sort: '', action: `${SAVE}${file.id}` },
    ...(reply.may.remove
      ? [
          ctx.asking === file.id
            ? { text: t('review.files.confirm'), sort: '', action: `${CONFIRM}${file.id}` }
            : { text: t('review.files.remove'), sort: '', action: `${REMOVE}${file.id}` },
        ]
      : []),
  ]);
  const title = t('review.files.title');
  return {
    id: 'machine-files',
    title,
    header: cols.map((col) => ({ label: t(`review.files.col.${col}`), numeric: col === 'size' })),
    rows,
    chips: [],
    words: tableWords(ctx.c, title, rows.length),
  };
}
