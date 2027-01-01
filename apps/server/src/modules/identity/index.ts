import { defineModule } from '../../kernel/index.js';
import { registerIdentityRoutes } from './routes.js';

export {
  activePeople,
  maintenanceCrew,
  activePerson,
  countOtherTenants,
  deleteTenantBySlug,
  deleteTenantOnPlan,
  ensurePendingPerson,
  insertPeople,
  insertSharedLogin,
  insertTenant,
  jobTenantIds,
  lockTenantBySlug,
  loginsByUsername,
  usernamesOf,
  listPeople,
  peopleByIds,
  peopleForEngine,
  personCode,
  purgeDeadSessions,
  redactionTerms,
  resolveTenant,
  setTenantPlan,
  tenantsOnPlan,
  tenantInfo,
  type NewPerson,
  type RedactionTerms,
  type TenantRow,
} from './repo.js';
export {
  ErasedPersonError,
  ErasureKeyMissing,
  erasedNamesAmong,
  erasePerson,
  erasureHash,
  erasureNameHash,
  refuseErasedEdit,
  normaliseName,
  normalisePhone,
  refuseErased,
} from './repo/erasure.js';
export { searchPeople, type PersonSearchRow } from './repo/search.js';
export { alertPeople, type AlertPerson } from './repo/alert.js';
export { nameCodes, personNames } from './repo/names.js';
export { floorPeople, peopleInRoles, type FloorPerson } from './repo/floor-people.js';
export {
  accessRoleByKey,
  customRoleById,
  lockAccessWrites,
  loginCapabilities,
} from './repo/access.js';
export { viewAs } from './access-view.js';
export { accessRoleOf, grantsOf } from './service.js';
export { findLogin } from './repo.js';
export {
  actingTeams,
  listActingChoices,
  peopleOnSharedPhones,
  type ActingChoice,
} from './repo/acting.js';
export { setTenantLogo, tenantLogoId, updateTenantProfile } from './repo/profile.js';
export {
  clearActingPerson,
  disableLoginsOfPerson,
  endSessions,
  insertLogin,
  insertPerson,
  listLoginAdmin,
  listPersonAdmin,
  lockActivePerson,
  loginRolesOf,
  lockLiveActing,
  lockPerson,
  lockPeopleWrites,
  loginAdminById,
  loginNames,
  loginsOfPerson,
  otherAdminCount,
  peopleWithRole,
  personsOfLogins,
  personAdminById,
  updateLogin,
  updatePerson,
  type ActingCheck,
  type LoginChange,
  type PersonFields,
} from './repo/people.js';
export { lockLiveSession } from './repo/session.js';
export {
  employeeCodeTaken,
  rosterNames,
  rosterPeople,
  updateRosterPerson,
} from './repo/roster-people.js';
export { hashPassword } from './routes.js';
export {
  SUPPORT_NOT_ALLOWED,
  authenticate,
  hashToken,
  passwordMessage,
  refuseSupport,
  requireAuth,
  tenantSlugFromHost,
} from './service.js';
export {
  SUPPORT_WRITES,
  parseSupportKeys,
  supportAuthenticator,
  type SupportKeys,
} from './support-auth.js';

export const identityModule = defineModule({ name: 'identity', register: registerIdentityRoutes });
export { createRedactor, type AiJson, type Redactor } from './redact.js';
export {
  disableLogin,
  insertRollLogin,
  insertRollPerson,
  keepRollPerson,
  movePersonRows,
  renamePerson,
  restartLogin,
  retirePeople,
  rollPeople,
  shareLogin,
  switchOffPerson,
  type RollFields,
  type RollPerson,
} from './repo/roll.js';
export {
  codedPlaceholders,
  deactivatePlaceholder,
  personColumns,
  type Placeholder,
} from './repo/placeholders.js';
