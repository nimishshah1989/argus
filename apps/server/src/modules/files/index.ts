import { defineModule } from '../../kernel/index.js';
import { registerFiles } from './routes.js';

export {
  attachmentContent,
  attachmentsOf,
  blankAttachments,
  insertAttachment,
  insertFileRow,
  manualContent,
  purgeVoiceContent,
  type AttachmentRow,
} from './repo.js';
export {
  insertTicketPhoto,
  ticketPhotoContent,
  ticketPhotoCount,
  ticketPhotos,
  type TicketPhotoRow,
  insertMachineFile,
  machineFileContent,
  machineFileCount,
  machineFiles,
  machinePhoto,
  removeMachineFile,
  type MachineFileRow,
} from './repo.js';
export { cleanName, sniff, DOCUMENT_MAX_BYTES, PHOTO_MAX_BYTES } from './attachment.js';
export { sha256 } from './store.js';
export { createLocalFileStore, type ObjectStore } from './store.js';

export const filesModule = defineModule({ name: 'files', register: registerFiles });
