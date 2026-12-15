import { defineModule } from '../../kernel/index.js';
import { registerSetupRoutes } from './setup/routes.js';

export const importsModule = defineModule({ name: 'imports', register: registerSetupRoutes });

export { importBhavin, undoImport } from './bhavin.js';
export { importRealExport } from './real-import.js';
export { looksLikeBhavinExport } from './bhavin-export.js';
export { IMPORT_LIMITS } from './json.js';
export {
  CliUsageError,
  assertAppApiRole,
  assertProductionAccess,
  assertRouterRole,
  parseCliArgs,
  type CliCommand,
} from './security.js';
export {
  countImportBatches,
  dropUnloadedSetupBatches,
  failBatch,
  heldSourceRefs,
  legacyYearByTicket,
  lockBatchRow,
  noImportInFlight,
  stripOldImportPayloads,
  stuckBatches,
  type StuckBatch,
} from './repo.js';
export { setupReadFeature } from './setup/document.js';
export {
  dropStaleUploadBatches,
  finishUploadBatch,
  insertUploadBatch,
  pendingUploadBatch,
} from './repo/uploads.js';
export { readGrid } from './setup/file.js';
