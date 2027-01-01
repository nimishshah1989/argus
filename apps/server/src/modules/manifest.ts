// Module manifest (ticket 03): pure data that tools/check-boundaries.ts enforces. No imports.

/** Tables each module owns; only that module's repo.ts (or repo/ folder) may name them in SQL. */
export const OWNERS: Readonly<Record<string, readonly string[]>> = {
  ops: ['audit_log', 'audit_purge'],
  identity: [
    'tenant',
    'person',
    'login',
    'session',
    'platform_access',
    'access_role',
    'auth_lookup',
    'tenant_by_slug',
    'tenant_info',
    'tenant_update_profile',
    'tenant_set_logo',
    'tenant_logo',
    'job_tenant_ids',
    'erase_person',
    'erase_json_values',
    'offboard_tenant',
    'platform_access_guard',
  ],
  people: [],
  plant: [
    'segment',
    'machine_group',
    'machine',
    'machine_move',
    'list_item',
    'shift',
    'setting',
    'glossary_term',
    'ui_translation',
    'pm_plan',
    // The types of PM a company runs (ADR 0278).
    'pm_type',
    'asset_register',
    // AMC, warranty, legal test and calibration types (ADR 0343).
    'service_type',
    'intervention',
    // Maker specs per machine model (ADR 0280).
    'machine_model',
  ],
  files: ['file'],
  notifications: ['push_subscription', 'notification'],
  accountability: ['sla_policy', 'sla_timer', 'roster_entry', 'escalation_rule'],
  reports: [],
  tickets: [
    'ticket',
    'ticket_event',
    'crew_member',
    'work_segment',
    'breakdown_report',
    'breakdown_report_person',
    'command_idempotency',
    'ref_counter',
    'import_undo',
    // Word rules a plant approves for the part and fault reader (ADR 0331).
    'fault_code_rule',
    // Plant tasks that repeat like a calendar event; each day's task is a ticket (ADR 0450).
    'task_series',
  ],
  imports: ['import_batch', 'import_row'],
  ai: ['ai_suggestion', 'document', 'document_chunk', 'document_question', 'document_page'],
  analytics: [],
  search: [],
  // Migration 0017 (ADR 0082): the tables of the five modules the 14 Dec build adds. Each is listed here before its
  // module folder exists, so the threads that build them never edit the same lines.
  spares: ['spare', 'spare_issue'],
  pm: ['pm_occurrence', 'pm_assignment', 'pm_check'],
  roster: ['position', 'placement', 'plan_snapshot'],
  conversation: ['thread', 'message', 'thread_member'],
  dashboards: ['dashboard'],
  // The emergency button (ADR 0185).
  safety: ['emergency'],
  // Leave requests and their sign-off trail (ADR 0431).
  leave: ['leave_request'],
  // Reports from inside the app (ADR 0285).
  feedback: ['feedback_report'],
  // Floor Mode phones, their append-only log and the gate-code key (ADR 0340).
  floor: ['floor_phone', 'floor_log', 'floor_key'],
  // Travel claims: a person's month and its trips (ADR 0420).
  travel: ['travel_claim', 'travel_trip'],
};

/** Which modules each module may call (through their index.ts). Acyclic, bottom-up. */
export const CALLS: Readonly<Record<string, readonly string[]>> = {
  ops: [],
  identity: ['ops'],
  plant: ['identity', 'files', 'ops'],
  people: ['identity', 'notifications', 'plant', 'tickets', 'ops'],
  files: ['identity', 'ops'],
  notifications: ['identity', 'plant', 'ops'],
  tickets: ['identity', 'plant', 'files', 'notifications', 'ops'],
  accountability: ['tickets', 'identity', 'plant', 'notifications', 'ops'],
  reports: ['tickets', 'identity', 'plant', 'files', 'analytics', 'ops', 'spares', 'pm'],
  imports: [
    'tickets',
    'identity',
    'plant',
    'people',
    'files',
    'ops',
    'ai',
    'accountability',
    'analytics',
  ],
  ai: ['tickets', 'identity', 'plant', 'files'],
  analytics: ['tickets', 'identity', 'plant', 'pm', 'ops'],
  search: ['tickets', 'identity', 'plant'],
  spares: ['imports', 'tickets', 'identity', 'plant', 'files', 'ops'],
  pm: ['tickets', 'identity', 'plant', 'notifications', 'ops'],
  roster: ['identity', 'plant', 'ops'],
  conversation: ['pm', 'tickets', 'identity', 'plant', 'files', 'notifications', 'ops'],
  dashboards: ['analytics', 'identity', 'ops'],
  safety: ['accountability', 'identity', 'plant', 'notifications', 'ops'],
  leave: ['identity', 'plant', 'notifications', 'ops'],
  feedback: ['identity', 'files', 'ops'],
  floor: ['roster', 'identity', 'plant', 'notifications', 'ops'],
  travel: ['reports', 'identity', 'plant', 'ops'],
};

/** A call outside CALLS that stays until its ticket removes it; `file` is repo-relative. */
export interface CallException {
  file: string;
  module: string;
  until: string;
}

export const EXCEPTIONS: readonly CallException[] = [];
