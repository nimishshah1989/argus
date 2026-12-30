/**
 * Photos on Add machine (Nimish 30 Dec, ADR 0410): a machine photo and a nameplate photo, both optional, kept in the
 * machine's documents. Replaces the "Add from photos" screen (S91, ADR 0380), which Nimish dropped the same day.
 */
export const machinePhotosEn = {
  'review.addMachine.photo.title': 'Photos (if you have them)',
  'review.addMachine.photo.sub':
    'Not needed to add the machine. They are kept in the machine’s documents; nothing is read from them.',
  'review.addMachine.photo.machine': 'Machine photo',
  'review.addMachine.photo.machineNote': 'The whole machine, so people know which one it is.',
  'review.addMachine.photo.plate': 'Nameplate photo',
  'review.addMachine.photo.plateNote': 'The plate with make, model and serial number.',
  'review.addMachine.photo.add': 'Add photo',
  'review.addMachine.photo.change': 'Change photo',
  'review.addMachine.photo.remove': 'Remove',
  'review.addMachine.photo.failed':
    'The machine was added, but a photo did not upload: {{reason}}. Send it again, or close and add it later in the machine’s documents.',
  'review.addMachine.photo.retry': 'Send the photo again',
  'review.addMachine.photo.skip': 'Close without the photo',
} as const;
