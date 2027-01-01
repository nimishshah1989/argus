import { defineModule } from '../../kernel/index.js';
import { registerPlantRoutes } from './routes.js';

export {
  hasShifts,
  removeNudgeAck,
  saveNudgeAck,
  selectFocusNotes,
  selectNudgeAck,
  selectNudgeAcks,
  setMachineCriticality,
  deleteSetting,
  upsertSetting,
  countListItems,
  listOfItem,
  type StoredSetting,
} from './repo/config.js';
export {
  activeListItems,
  activeMachineByCode,
  listItem,
  lockoutFlagged,
  lockoutSteps,
  machineByCode,
  machineFamily,
  machinesByIds,
  offBoardMachineIds,
  productionDateAt,
  setting,
  shiftCodeAt,
  shiftLengths,
  shiftNowAt,
  shiftsOf,
  shiftWindows,
  switchedOffListItems,
  type MachineFamily,
  type ShiftNow,
  type MachineRow,
} from './repo/reads.js';
export {
  machineCodes,
  machineCodesInSegments,
  searchMachines,
  searchTerms,
  type MachineSearchRow,
  type SearchTerms,
} from './repo/search.js';
export { ensureLockoutSteps } from './lockout.js';
export { registerApprovalHook } from './approvals-engine.js';
export { plantGlossary } from './repo/glossary-read.js';
export { ensureLegacyListEntries } from './legacy-lists.js';
export { ensureFailureCodes, failureCodeIndexOf } from './failure-codes.js';
export {
  ensureSettingRow,
  listsForEngine,
  machinesForEngine,
  movesForEngine,
  pmPlansForEngine,
  pmPlansForInsights,
  shiftsForEngine,
  waitReasonsForInsights,
} from './repo/analytics.js';
export {
  insertIntervention,
  interventionsForInsights,
  interventionTargetProblem,
  type InterventionInput,
} from './repo/interventions.js';
export { settingRowStore } from './repo/setting-row.js';
export { glossaryWords } from './repo/glossary-words.js';
export { rosterMachines } from './repo/roster-machines.js';
export { cellNamed } from './repo/cell-named.js';
export {
  assetRegistersForEngine,
  dueRegisterItems,
  type DueRegisterItem,
} from './repo/asset-registers.js';
export { actorOf, forbidden } from './actor.js';
export { mayViewBoard } from './board-access.js';
export { registerResource } from './settings-routes.js';
export {
  machineMakeModel,
  machineMakeModels,
  type MachineMakeModel,
} from './repo/machine-makes.js';
export type { KeptSpecs } from './repo/machine-models.js';
export {
  resourceWriter,
  settingsWriter,
  type SettingsPath,
  type SettingsWriter,
} from './settings-writer.js';
export { ensureServiceTypeDefaults, serviceRemindDays } from './repo/service-types.js';
export { plantClock, plantToday, type Problem, type Resource } from './settings-resources.js';
export { shiftIsOn, type Row, type Store } from './repo/plant-settings.js';
export { docHeadsOf, passwordChangeEnforced } from './service.js';
export { approvalStepsOf, leaveSettingsOf } from './approval-steps.js';
export {
  activePlanForMachine,
  assetRegisterById,
  insertAssetRegister,
  insertPmPlan,
  pmPlanById,
  pmPlanForMachine,
  pmPlansByIds,
  pmPlansForScheduling,
  recordPmCompletion,
  type AssetKind,
  type AssetRegisterInput,
  type AssetRegisterRow,
  type PmPlan,
  type PmPlanDraftInput,
  type PmPlanType,
  type PmScheduledPlan,
} from './repo/records.js';

export { pmChecklistFor } from './repo/pm-checklists.js';
export { pmPlanCoverage } from './repo/setup-coverage.js';
export {
  saveMachineTypeChange,
  setPlanLastDone,
  syncPmTypePlans,
  typedPmPlanIds,
  typedPmPlans,
  type MachineTypedPlan,
} from './repo/pm-types.js';
export { categoryPmPlan, machinesOfKind, pmMachineKinds, startFullPm } from './repo/pm-setup.js';
export { pmTypesOfKind } from './settings-pm-types.js';
export {
  machineModelByKey,
  machineModels,
  modelReply,
  modelSheets,
  type ModelRow,
} from './repo/machine-models.js';

export const plantModule = defineModule({ name: 'plant', register: registerPlantRoutes });
