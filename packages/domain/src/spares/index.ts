/** What the server and the screens use of the spares rules (ADR 0090); the rest stays inside this folder. */
export { isLow, qty3, shortBy, stockNow } from './stock.js';
export {
  cellText,
  fileNumber,
  findHeadings,
  mappingProblem,
  readStockRows,
  suggestMapping,
} from './stock-file.js';
export type { FileGrid, FileProblem, StockFileRow, StockMapping } from './stock-file.js';
export { namesInReportText, spareKey, suggestMatches } from './match.js';
export { CRITICAL_DAYS, isCriticalCandidate } from './critical.js';
export { spareWaitMinutes } from './waits.js';
