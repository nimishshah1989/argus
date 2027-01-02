import {
  manualListSchema,
  manualQuestionSchema,
  manualSchema,
  type Manual,
  type ManualQuestion,
} from '@uptimo/shared/manuals';
import {
  manualPagesReplySchema,
  manualPageTextSchema,
  manualSearchReplySchema,
  manualWithheldReplySchema,
  ticketManualReplySchema,
  type ManualKind,
  type ManualSearchReply,
  type TicketManualReply,
} from '@uptimo/shared/manual-library';
import { blobOf, http } from '../../../data/index.js';

/** Ask the manual's calls (ADR 0166), in their own file: api.ts is over the size limit. */

const json = (body: unknown): RequestInit => ({
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export async function searchMachineManuals(
  machineId: string,
  q: string,
): Promise<ManualSearchReply> {
  const query = new URLSearchParams({ q }).toString();
  return manualSearchReplySchema.parse(
    await http<unknown>(`/api/v1/machines/${machineId}/manual-search?${query}`),
  );
}

export async function ticketManuals(ticketId: string): Promise<TicketManualReply> {
  return ticketManualReplySchema.parse(
    await http<unknown>(`/api/v1/tickets/${ticketId}/manual-search`),
  );
}

export async function askManual(
  machineId: string,
  question: string,
  ticketId?: string,
): Promise<ManualQuestion> {
  return manualQuestionSchema.parse(
    await http<unknown>(`/api/v1/machines/${machineId}/manual-questions`, {
      method: 'POST',
      ...json(ticketId ? { question, ticketId } : { question }),
    }),
  );
}

export async function manualQuestion(id: string): Promise<ManualQuestion> {
  return manualQuestionSchema.parse(await http<unknown>(`/api/v1/manual-questions/${id}`));
}

export async function markHelped(id: string, helped: boolean): Promise<void> {
  await http<unknown>(`/api/v1/manual-questions/${id}/helped`, {
    method: 'PUT',
    ...json({ helped }),
  });
}

export async function machineManuals(machineId?: string): Promise<Manual[]> {
  const q = machineId ? `?machineId=${machineId}` : '';
  return manualListSchema.parse(await http<unknown>(`/api/v1/manuals${q}`)).manuals;
}

export async function oneManual(id: string): Promise<Manual> {
  return manualSchema.parse(await http<unknown>(`/api/v1/manuals/${id}`));
}

export async function manualPages(id: string) {
  return manualPagesReplySchema.parse(await http<unknown>(`/api/v1/manuals/${id}/pages`)).pages;
}

export async function pageText(id: string, page: number): Promise<string> {
  return manualPageTextSchema.parse(await http<unknown>(`/api/v1/manuals/${id}/pages/${page}`))
    .text;
}

/** The page picture's bytes (the API takes only a Bearer token); usePagePicture turns them into an address. */
export async function pagePicture(id: string, page: number): Promise<Blob> {
  return blobOf(`/api/v1/manuals/${id}/pages/${page}/picture`);
}

export async function checkPage(id: string, page: number, text?: string): Promise<void> {
  await http<unknown>(`/api/v1/manuals/${id}/pages/${page}/check`, {
    method: 'PUT',
    ...json(text === undefined ? {} : { text }),
  });
}

export async function saveWords(id: string, words: Record<string, string>): Promise<Manual> {
  return manualSchema.parse(
    await http<unknown>(`/api/v1/manuals/${id}`, { method: 'PATCH', ...json({ words }) }),
  );
}

/** ADR 0473: read a manual's pages again, keeping words and checks. */
export async function readAgain(id: string): Promise<Manual> {
  return manualSchema.parse(
    await http<unknown>(`/api/v1/manuals/${id}/read-again`, { method: 'POST' }),
  );
}

export async function hiddenRows(id: string) {
  return manualWithheldReplySchema.parse(await http<unknown>(`/api/v1/manuals/${id}/withheld`))
    .rows;
}

export async function setRowHidden(rowId: string, withheld: boolean): Promise<void> {
  await http<unknown>(`/api/v1/manual-rows/${rowId}`, { method: 'PUT', ...json({ withheld }) });
}

export interface UploadAsk {
  file: File;
  title: string;
  kind: ManualKind;
  models: string;
}

/** The PDF itself is the body; title, kind and models go in the address, as the server reads them. */
export async function uploadManual(ask: UploadAsk): Promise<Manual> {
  const query = new URLSearchParams({ title: ask.title, kind: ask.kind, models: ask.models });
  return manualSchema.parse(
    await http<unknown>(`/api/v1/manuals?${query.toString()}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/pdf',
        'x-file-name': encodeURIComponent(ask.file.name),
      },
      body: ask.file,
    }),
  );
}
