import { defineModule } from '../../kernel/index.js';
import {
  auditPage,
  countAuditRows,
  entityTrail,
  recordAudit,
  recordSupportCall,
  supportCalls,
  type AuditEntry,
  type AuditPageFilter,
  type AuditPageRow,
  type EntityTrailRow,
  type SupportCallEntry,
  type SupportCallRow,
} from './repo.js';

export { countAuditRows };

export const audit = {
  record: recordAudit,
  supportCall: recordSupportCall,
  supportCalls,
  page: auditPage,
  trail: entityTrail,
};
export type {
  AuditEntry,
  AuditPageFilter,
  AuditPageRow,
  EntityTrailRow,
  SupportCallEntry,
  SupportCallRow,
};

export const opsModule = defineModule({ name: 'ops', register: () => undefined });
