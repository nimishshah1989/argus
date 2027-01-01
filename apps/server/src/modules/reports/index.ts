import { defineModule } from '../../kernel/index.js';
import { registerReports } from './routes.js';

/** The PDF maker other modules print through (travel claims, ADR 0420). */
export { renderPdf } from './pdf.js';
export { renderOrBusy, sendBytes } from './pdf-send.js';

export const reportsModule = defineModule({ name: 'reports', register: registerReports });
