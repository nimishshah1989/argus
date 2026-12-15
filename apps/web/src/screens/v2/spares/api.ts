import type {
  ConsumptionFileReply,
  ConsumptionReply,
  CriticalReply,
  Spare,
  SpareLine,
  SpareLineAdd,
  SpareListReply,
  SpareQueueReply,
  SparesAnalysisReply,
  StockCheckBody,
  StockPreviewReply,
  StockUploadReply,
  TicketSparesReply,
} from '@uptimo/shared';
import { downloadFile, http } from '../../../data/index.js';

/** The spares routes (ADR 0090), served by the spares module on main. */
const P = '/api/v1/spares';
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body === undefined
    ? {}
    : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
});

export const SPARES_KEY = ['spares'] as const;
export const listKey = (q = '') => ['spares', 'list', q] as const;
export const QUEUE_KEY = ['spares', 'queue'] as const;
export const CRITICAL_KEY = ['spares', 'critical'] as const;
export const CONSUMPTION_KEY = ['spares', 'consumption'] as const;
export const analysisKey = (from: string, to: string) => ['spares', 'analysis', from, to] as const;
export const ticketKey = (id: string) => ['spares', 'ticket', id] as const;

export const getSpares = (q = ''): Promise<SpareListReply> =>
  http(`${P}${q ? `?q=${encodeURIComponent(q)}` : ''}`);
/** The close-out search: a short page of spares whose name, code or other spelling holds `q`. */
export const pickSpares = (q: string): Promise<SpareListReply> =>
  http(`${P}?limit=picker&q=${encodeURIComponent(q)}`);
export const getQueue = (): Promise<SpareQueueReply> => http(`${P}/queue`);
export const getCritical = (): Promise<CriticalReply> => http(`${P}/critical`);
export const getConsumption = (): Promise<ConsumptionReply> => http(`${P}/consumption`);
export const getAnalysis = (from: string, to: string): Promise<SparesAnalysisReply> =>
  http(`${P}/analysis?from=${from}&to=${to}`);

export const collectNames = (): Promise<unknown> => http(`${P}/queue/collect`, json('POST'));
export const mergeName = (id: string, intoSpareId: string): Promise<{ spare: Spare }> =>
  http(`${P}/${id}/merge`, json('POST', { intoSpareId }));
export const acceptName = (id: string, code: string): Promise<{ spare: Spare }> =>
  http(`${P}/${id}/accept`, json('POST', { code }));
export const decideCritical = (id: string, critical: boolean): Promise<{ spare: Spare }> =>
  http(`${P}/${id}/critical`, json('POST', { critical }));

/** The stock file goes up as it is; nothing loads until `loadStock`. */
export const uploadStock = (file: File): Promise<StockUploadReply> =>
  http(`${P}/stock/upload`, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent(file.name),
    },
    body: file,
  });
export const checkStock = (batchId: string, body: StockCheckBody): Promise<StockPreviewReply> =>
  http(`${P}/stock/batches/${batchId}/check`, json('POST', body));
export const loadStock = (batchId: string, body: StockCheckBody): Promise<unknown> =>
  http(`${P}/stock/batches/${batchId}/load`, json('POST', body));

/** A new consumption file of every line not yet sent, then its bytes, saved under the server's name. */
export async function makeConsumptionFile(): Promise<ConsumptionFileReply> {
  const file = await http<ConsumptionFileReply>(`${P}/consumption/file`, json('POST'));
  await downloadConsumptionFile(file);
  return file;
}
export const downloadConsumptionFile = (file: ConsumptionFileReply): Promise<void> =>
  downloadFile(`${P}/consumption/file?sentAt=${encodeURIComponent(file.sentAt)}`, file.fileName);

export const getTicketLines = (ticketId: string): Promise<TicketSparesReply> =>
  http(`/api/v1/tickets/${ticketId}/spares`);
export const addTicketLine = (ticketId: string, body: SpareLineAdd): Promise<{ line: SpareLine }> =>
  http(`/api/v1/tickets/${ticketId}/spares`, json('POST', body));
export const voidLine = (lineId: string): Promise<{ line: SpareLine }> =>
  http(`/api/v1/spare-lines/${lineId}/void`, json('POST'));
