import { z } from 'zod';

export const AI_FEATURES = [
  'diagnosis',
  'setup_read',
  'manual_answer',
  'manual_hint',
  'machine_plate',
  'model_lookup',
] as const;
export type AiFeatureName = (typeof AI_FEATURES)[number];
/** `import_batch`: an uploaded setup document waiting to be read (ADR 0136). */
/** `document_question`: a question asked of a machine's manuals (ADR 0165). */
/** `machine_photo`: a photo of a machine's details plate, by its file id (ADR 0380). */
/** `machine_model_key`: a model as the plant spells it, by `modelSubjectId(modelKey)` (ADR 0380). */
export const AI_SUBJECT_TYPES = [
  'ticket',
  'import_batch',
  'document_question',
  'machine_photo',
  'machine_model_key',
] as const;
export type AiSubjectType = (typeof AI_SUBJECT_TYPES)[number];

/** What each feature is about: a suggestion stored under another subject would be read by nothing. */
export const AI_FEATURE_SUBJECT: Record<AiFeatureName, AiSubjectType> = {
  diagnosis: 'ticket',
  setup_read: 'import_batch',
  manual_answer: 'document_question',
  manual_hint: 'ticket',
  machine_plate: 'machine_photo',
  model_lookup: 'machine_model_key',
};

export const aiSuggestPayloadSchema = z
  .object({
    v: z.literal(1),
    tenantId: z.guid(),
    feature: z.enum(AI_FEATURES),
    subjectType: z.enum(AI_SUBJECT_TYPES),
    subjectId: z.guid(),
    promptVersion: z.string().min(1).max(40),
  })
  .strict()
  .refine((payload) => AI_FEATURE_SUBJECT[payload.feature] === payload.subjectType, {
    message: 'this feature is not about that kind of subject',
    path: ['subjectType'],
  });
export type AiSuggestPayload = z.infer<typeof aiSuggestPayloadSchema>;

export const aiConsentSchema = z.object({
  status: z.enum(['granted', 'withdrawn']),
  signedOn: z.string().date(),
  fileId: z.guid(),
  wordingVersion: z.string().min(1).max(40),
  recordedByLoginId: z.guid(),
  /**
   * What the company agreed to (ADR 0381): only these features may send its data. Absent means every feature, as the
   * wording before 30 Dec 2026 read. A letter for plate reading alone is `['machine_plate']`.
   */
  features: z.array(z.enum(AI_FEATURES)).min(1).optional(),
}); // setting key 'ai.consent'
export type AiConsent = z.infer<typeof aiConsentSchema>;

/** Whether a granted consent covers this feature (ADR 0381). */
export const consentCovers = (consent: AiConsent, feature: AiFeatureName): boolean =>
  consent.status === 'granted' &&
  (consent.features === undefined || consent.features.includes(feature));
// setting key 'ai.monthlyCapUsd'. Finite and bounded: an overflowed number is stored as null, which turns AI off.
export const aiMonthlyCapUsdSchema = z.number().positive().finite().max(100_000);

export const AI_OUTCOMES = [
  'ok',
  'feature_off',
  'no_provider',
  'no_consent',
  'no_residency',
  'cap_reached',
  'stale',
  'redaction_failed',
  'provider_error',
  'rate_limited',
  'overloaded',
  'provider_rejected',
  'schema_invalid',
  'duplicate',
] as const;
export type AiOutcome = (typeof AI_OUTCOMES)[number];
/** Outcomes that can be stored on a row: the others never create or change one. */
export const AI_ROW_OUTCOMES = [
  'ok',
  'redaction_failed',
  'provider_error',
  'rate_limited',
  'overloaded',
  'provider_rejected',
  'schema_invalid',
] as const;
export type AiRowOutcome = (typeof AI_ROW_OUTCOMES)[number];
export const AI_SUGGESTION_STATUSES = ['running', 'retry_wait', 'ready', 'failed'] as const;

export const diagnosisCoverageSchema = z
  .object({
    thisMachine: z.number().int().min(0), // past tickets sent for this machine
    withNotes: z.number().int().min(0), // of those, with a closing note of 3+ words
    sameModel: z.number().int().min(0), // past tickets sent from same-model machines
    sameModelMachines: z.number().int().min(0), // distinct machines among them
    templatesLeftOut: z.number().int().min(0), // rows left out as template notes
  })
  .strict();
export const diagnosisCandidateV1Schema = z
  .object({
    cause: z.string(),
    firstCheck: z.string(),
    expectedFix: z.string(),
    evidenceTicketIds: z.array(z.guid()).max(8),
    isGuess: z.boolean(),
  })
  .strict();
/** Stored in `ai_suggestion.output` for feature 'diagnosis' (D22). Every number in it is set by code. */
export const diagnosisOutputV1Schema = z
  .object({
    v: z.literal(1),
    safetyFlagged: z.boolean(),
    safetyReason: z.string(),
    safetyWords: z.array(z.string()),
    candidates: z.array(diagnosisCandidateV1Schema).max(3),
    coverage: diagnosisCoverageSchema,
  })
  .strict();
export type DiagnosisCoverage = z.infer<typeof diagnosisCoverageSchema>;
export type DiagnosisOutputV1 = z.infer<typeof diagnosisOutputV1Schema>;

/** What `GET /api/v1/tickets/:id/diagnosis` says (slice 72c). `diagnosis` is non-null exactly when `state` is 'ready'. */
export const DIAGNOSIS_STATES = ['none', 'pending', 'failed', 'ready'] as const;
export const diagnosisReplySchema = z
  .object({
    state: z.enum(DIAGNOSIS_STATES),
    diagnosis: z
      .object({
        createdAt: z.string().datetime({ offset: true }),
        /** True when the test provider wrote it (no AI key set): a sample, not a real diagnosis. */
        sample: z.boolean(),
        safetyFlagged: z.boolean(),
        safetyReason: z.string(),
        safetyWords: z.array(z.string()),
        coverage: diagnosisCoverageSchema,
        candidates: z
          .array(
            z
              .object({
                cause: z.string(),
                firstCheck: z.string(),
                expectedFix: z.string(),
                isGuess: z.boolean(),
                evidence: z
                  .array(z.object({ ticketId: z.guid(), ref: z.string() }).strict())
                  .max(8),
              })
              .strict(),
          )
          .max(3),
      })
      .strict()
      .nullable(),
  })
  .strict()
  .refine((r) => (r.state === 'ready') === (r.diagnosis !== null), {
    message: 'diagnosis is set exactly when state is ready',
    path: ['diagnosis'],
  });
export type DiagnosisReply = z.infer<typeof diagnosisReplySchema>;
