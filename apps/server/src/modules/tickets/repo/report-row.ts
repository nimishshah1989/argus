import type { PoolClient, QueryResult } from 'pg';
import type { Glossary } from '@uptimo/domain/glossary';
import { plantGlossary } from '../../plant/index.js';
import { failureCodeField, NOT_A_FAILURE_CODE, ReportValidationError } from './failure-code.js';
import {
  personReading,
  readingCodeValues,
  storedReading,
  suggestionFor,
  type Suggestion,
  UnknownCodeError,
  type PersonCodes,
  type StoredReading,
} from './fault-reading.js';
import { readingValues } from './reading.js';
import { approvedRules } from './fault-learning.js';
import type { PlantRule } from '@uptimo/domain/fault-codes';

export interface ReportValues {
  date: string;
  shiftCode: string;
  problem: string;
  observedBy: string | null;
  correctiveAction: string | null;
  /** The words as spoken, beside the English above (migration 0042). Stored; no reply carries them yet. */
  problemLang: string | null;
  correctiveActionLang: string | null;
  downtimeMin: number;
  responseMin: number | null;
  repairMin: number | null;
  breakdownCategory: string | null;
  maintCode: string | null;
  spareUsed: string | null;
  rootCause: string | null;
  failureComponent: string | null;
  failureMode: string | null;
  failureCause: string | null;
  failureAction: string | null;
  pmReport: string | null;
  /** Part and fault codes a person picked or confirmed (ADR 0330); null when the app should read the words. */
  personCodes: PersonCodes | null;
  /** The fields that person looked at (ADR 0332); null when they sent no list, so all of them count. */
  personChecked?: readonly string[] | null;
  handoverPersonId: string | null;
  handoverName: string | null;
}

/**
 * A person's codes when they sent any (checked against the lists), else the codes the app is sure of from the words.
 * A person who sent an empty set still gets the app's reading: nothing was picked.
 */
function codesFor(
  values: ReportValues,
  glossary: Glossary,
  rules: readonly PlantRule[],
): StoredReading & { cause: string | null; suggested: Suggestion | null } {
  try {
    const person = values.personCodes ? personReading(values.personCodes) : null;
    if (person?.source === 'person') {
      // Both halves of the check: what the app suggested for these words, beside what the person chose.
      const suggested = suggestionFor(values.problem, values.correctiveAction, glossary, rules);
      const checked = values.personChecked ? { checked: values.personChecked } : {};
      return { ...person, suggested: { ...suggested, ...checked } };
    }
  } catch (error) {
    if (error instanceof UnknownCodeError)
      throw new ReportValidationError(error.field, error.message);
    throw error;
  }
  return {
    ...storedReading(values.problem, values.correctiveAction, glossary, rules),
    cause: null,
    suggested: null,
  };
}

const INSERT_REPORT_SQL = `INSERT INTO breakdown_report
  (tenant_id, ticket_id, machine_id, date, shift_code, problem, observed_by, corrective_action,
   downtime_min, response_min, repair_min, breakdown_category, maint_code, spare_used, root_cause,
   handover_name, handover_person_id, submitted_by_person_id,
   failure_component, failure_mode, failure_cause, failure_action, pm_report,
   problem_norm, problem_terms, action_norm, action_terms, cause_norm, cause_terms,
   problem_lang, corrective_action_lang,
   code_system, code_part, code_fault, code_action, code_source, code_read_version, code_cause,
   code_suggested)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,
    $24,$25,$26,$27,$28,$29,
    -- what the technician spoke on the report, else the words the floor worker approved on the ticket when the
    -- report keeps the ticket's problem as it is
    COALESCE($30::text, (SELECT t.problem_lang FROM ticket t
                          WHERE t.tenant_id = $1 AND t.id = $2 AND t.problem = $6)),
    $31, $32, $33, $34, $35, $36, $37, $38, $39)
  RETURNING id, submitted_at`;

export interface ReportRowOwner {
  tenantId: string;
  ticket: { id: string; machineId: string | null };
  actingPersonId: string | null;
}

/**
 * Writes the report row with the glossary's reading of its three free-text fields beside them (ADR 0106) and the
 * part and fault codes the app is sure of (ADR 0330, marked as read by the app), mapping
 * the database's failure-code refusal to the field it names.
 */
export async function insertReportRow(
  client: PoolClient,
  input: ReportRowOwner,
  values: ReportValues,
): Promise<QueryResult> {
  const glossary = await plantGlossary(client, input.tenantId);
  const codes = codesFor(values, glossary, await approvedRules(client, input.tenantId));
  try {
    return await client.query(INSERT_REPORT_SQL, [
      input.tenantId,
      input.ticket.id,
      input.ticket.machineId,
      values.date,
      values.shiftCode,
      values.problem,
      values.observedBy,
      values.correctiveAction,
      values.downtimeMin,
      values.responseMin,
      values.repairMin,
      values.breakdownCategory,
      values.maintCode,
      values.spareUsed,
      values.rootCause,
      values.handoverName,
      values.handoverPersonId,
      input.actingPersonId,
      values.failureComponent,
      values.failureMode,
      values.failureCause,
      values.failureAction,
      values.pmReport,
      ...readingValues(values.problem, glossary),
      ...readingValues(values.correctiveAction, glossary),
      ...readingValues(values.rootCause, glossary),
      values.problemLang,
      values.correctiveActionLang,
      ...readingCodeValues(codes),
      codes.cause,
      codes.suggested === null ? null : JSON.stringify(codes.suggested),
    ]);
  } catch (error) {
    // The list is the database's (`breakdown_report_check_failure_codes`): map its refusal, never re-check it here.
    const field = failureCodeField(error);
    if (field) throw new ReportValidationError(field, NOT_A_FAILURE_CODE);
    throw error;
  }
}
