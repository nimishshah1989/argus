import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { SpeechApproved, SpeechLang } from '@uptimo/shared';
import { insertFileRow } from '../../files/index.js';

type Db = Pick<PoolClient, 'query'>;

/**
 * Voice notes live in `ai_suggestion` (feature 'transcription'): the service's reading is the suggestion, the worker's
 * approval is the decision ('accepted' when nothing was changed, 'changed' otherwise). No table of their own (D17).
 * `output` holds { lang, field, heard, english, approved, loginId, audioBytes, fileId }.
 */
const FEATURE = 'transcription';
const SUBJECT = 'voice_note';
const VERSION = 'v1';
/** The phone's own recogniser: no service was called and nothing was recorded. */
export const BROWSER = 'browser';

export interface NewNote {
  tenantId: string;
  /** The slot taken for this note before the service was called. */
  id: string;
  loginId: string;
  personId: string | null;
  lang: SpeechLang;
  field: string;
  heard: string;
  english: string | null;
  /** Null unless the plant's consent says recordings are kept. */
  audio: { bytes: Buffer; mime: string } | null;
  audioBytes: number;
}

const EXT: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
};

export interface Slot {
  tenantId: string;
  provider: string;
  /** Calls since this instant count against `limit`. */
  since: Date;
  limit: number;
}

/**
 * Takes one of the plant's slots BEFORE the speech service is called, so the daily limit bounds the calls that are
 * paid for: one that fails or hears nothing has still used its slot. The lock makes two notes sent at once count
 * each other. Null: no slot is left. The phone's own recogniser costs nothing and is not counted.
 */
export async function reserveNote(tx: Db, slot: Slot): Promise<string | null> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `speech:${slot.tenantId}`,
  ]);
  const used = await tx.query(
    `SELECT count(*)::int AS n FROM ai_suggestion
      WHERE tenant_id = $1 AND feature = $2 AND created_at >= $3 AND model_ref <> $4`,
    [slot.tenantId, FEATURE, slot.since, BROWSER],
  );
  if ((used.rows[0].n as number) >= slot.limit) return null;
  const id = randomUUID();
  await tx.query(
    `INSERT INTO ai_suggestion (tenant_id, feature, subject_type, subject_id, prompt_version, model_ref, mode, status, attempts)
     VALUES ($1, $2, $3, $4, $5, $6, 'live', 'running', 1)`,
    [slot.tenantId, FEATURE, SUBJECT, id, VERSION, slot.provider],
  );
  return id;
}

/** What the service heard, put on the note's slot. Unapproved until the worker answers. */
export async function completeNote(tx: PoolClient, note: NewNote): Promise<void> {
  const fileId = note.audio
    ? await insertFileRow(tx, {
        tenantId: note.tenantId,
        key: `db:voice/${note.id}.${EXT[note.audio.mime] ?? 'wav'}`,
        mime: note.audio.mime,
        bytes: note.audio.bytes,
        content: note.audio.bytes,
        kind: 'voice',
        uploadedBy: note.personId,
      })
    : null;
  const output = {
    lang: note.lang,
    field: note.field,
    heard: note.heard,
    english: note.english,
    approved: null,
    loginId: note.loginId,
    audioBytes: note.audioBytes,
    fileId,
  };
  await tx.query(
    `UPDATE ai_suggestion SET status = 'ready', outcome = 'ok', output = $3, updated_at = now()
      WHERE tenant_id = $1 AND feature = $4 AND subject_id = $2 AND status = 'running'`,
    [note.tenantId, note.id, JSON.stringify(output), FEATURE],
  );
}

export type NoteFailure = 'provider_error' | 'rate_limited' | 'provider_rejected';

/** The call was made and gave nothing to check. `outcome` null: the service answered, with no words. */
export async function failNote(
  tx: Db,
  tenantId: string,
  id: string,
  outcome: NoteFailure | null,
): Promise<void> {
  await tx.query(
    `UPDATE ai_suggestion SET status = 'failed', outcome = $3, updated_at = now()
      WHERE tenant_id = $1 AND feature = $4 AND subject_id = $2 AND status = 'running'`,
    [tenantId, id, outcome, FEATURE],
  );
}

const decisionOf = (body: SpeechApproved): 'accepted' | 'changed' =>
  body.heard.trim() === body.approved.trim() ? 'accepted' : 'changed';

export interface Who {
  tenantId: string;
  loginId: string;
  personId: string | null;
}

/** The worker's approval of their own note, once. False: no such open note of this login. */
export async function approveNote(tx: Db, who: Who, body: SpeechApproved): Promise<boolean> {
  const result = await tx.query(
    `UPDATE ai_suggestion
        SET output = output || $5::jsonb, decision = $6, decided_by_person_id = $7, decided_by_login_id = $3,
            decided_at = now(), updated_at = now()
      WHERE tenant_id = $1 AND feature = $4 AND subject_id = $2 AND decision IS NULL
        AND output->>'loginId' = $9 AND output->>'heard' = $8`,
    [
      who.tenantId,
      body.noteId,
      who.loginId,
      FEATURE,
      JSON.stringify({ approved: body.approved, english: body.english || null }),
      decisionOf(body),
      who.personId,
      body.heard,
      who.loginId,
    ],
  );
  return (result.rowCount ?? 0) === 1;
}

/** A pair from the phone's own recogniser: heard and approved arrive together, and there is no recording. */
export async function insertBrowserPair(tx: Db, who: Who, body: SpeechApproved): Promise<void> {
  const output = {
    lang: body.lang,
    field: body.field,
    heard: body.heard,
    english: body.english || null,
    approved: body.approved,
    loginId: who.loginId,
    audioBytes: 0,
    fileId: null,
  };
  await tx.query(
    `INSERT INTO ai_suggestion (tenant_id, feature, subject_type, subject_id, prompt_version, model_ref, mode, status, outcome, output,
                                decision, decided_by_person_id, decided_by_login_id, decided_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'live', 'ready', 'ok', $7, $8, $9, $10, now())`,
    [
      who.tenantId,
      FEATURE,
      SUBJECT,
      randomUUID(),
      VERSION,
      BROWSER,
      JSON.stringify(output),
      decisionOf(body),
      who.personId,
      who.loginId,
    ],
  );
}

/** Every approved note of the plant, and how many were approved exactly as heard. */
export async function pairCounts(
  tx: Db,
  tenantId: string,
): Promise<{ notes: number; unchanged: number }> {
  const result = await tx.query(
    `SELECT count(*)::int AS notes, (count(*) FILTER (WHERE decision = 'accepted'))::int AS unchanged
       FROM ai_suggestion WHERE tenant_id = $1 AND feature = $2 AND decision IS NOT NULL`,
    [tenantId, FEATURE],
  );
  return result.rows[0] as { notes: number; unchanged: number };
}

export interface ApprovedPair {
  heard: string;
  approved: string;
}

/** The newest approved pairs, for the learner. */
export async function approvedPairs(
  tx: Db,
  tenantId: string,
  limit = 2000,
): Promise<ApprovedPair[]> {
  const result = await tx.query(
    `SELECT output->>'heard' AS heard, output->>'approved' AS approved FROM ai_suggestion
      WHERE tenant_id = $1 AND feature = $2 AND decision IS NOT NULL ORDER BY created_at DESC LIMIT $3`,
    [tenantId, FEATURE, limit],
  );
  return result.rows as ApprovedPair[];
}
