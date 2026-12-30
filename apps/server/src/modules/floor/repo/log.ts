import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** The append-only Floor Mode log (ADR 0340): lines are added, never changed. */

export interface NewLine {
  id: string;
  personId: string;
  phoneId: string | null;
  source: 'phone' | 'hr' | 'server';
  type: string;
  at: Date;
  receivedAt: Date;
  delayed: boolean;
  elapsedMs: number | null;
  bootId: string | null;
  data: Record<string, unknown>;
  aboutId?: string | null;
  authorPersonId?: string | null;
  note?: string | null;
}

/** Adds lines; a line whose id is already stored is skipped. Answers the ids added. */
export async function insertLines(
  tx: Db,
  tenantId: string,
  lines: readonly NewLine[],
): Promise<Set<string>> {
  if (lines.length === 0) return new Set();
  const rows = (
    await tx.query(
      `INSERT INTO floor_log (id, tenant_id, person_id, phone_id, source, type, at, received_at, delayed, elapsed_ms,
                              boot_id, data, about_id, author_person_id, note)
       SELECT x.id, $1, x.person_id, x.phone_id, x.source, x.type, x.at, x.received_at, x.delayed, x.elapsed_ms,
              x.boot_id, x.data, x.about_id, x.author_person_id, x.note
         FROM jsonb_to_recordset($2::jsonb) AS x(id uuid, person_id uuid, phone_id uuid, source text, type text,
              at timestamptz, received_at timestamptz, delayed boolean, elapsed_ms bigint, boot_id uuid, data jsonb,
              about_id uuid, author_person_id uuid, note text)
       ON CONFLICT (tenant_id, id) DO NOTHING
       RETURNING id`,
      [
        tenantId,
        JSON.stringify(
          lines.map((l) => ({
            id: l.id,
            person_id: l.personId,
            phone_id: l.phoneId,
            source: l.source,
            type: l.type,
            at: l.at.toISOString(),
            received_at: l.receivedAt.toISOString(),
            delayed: l.delayed,
            elapsed_ms: l.elapsedMs,
            boot_id: l.bootId,
            data: l.data,
            about_id: l.aboutId ?? null,
            author_person_id: l.authorPersonId ?? null,
            note: l.note ?? null,
          })),
        ),
      ],
    )
  ).rows;
  return new Set(rows.map((r) => r.id as string));
}

export interface LineRow {
  id: string;
  personId: string;
  phoneId: string | null;
  source: 'phone' | 'hr' | 'server';
  type: string;
  at: Date;
  receivedAt: Date;
  delayed: boolean;
  data: Record<string, unknown>;
  aboutId: string | null;
  authorPersonId: string | null;
  note: string | null;
}

/**
 * Lines of these people (all, when null) that happened in [from, to), oldest first. Heartbeats when asked, or only
 * each person's newest one ('newest'): enough to tell a crash loop is over without reading every beat.
 */
export async function linesBetween(
  tx: Db,
  tenantId: string,
  q: {
    personIds: readonly string[] | null;
    from: Date;
    to: Date;
    heartbeats: boolean | 'newest';
    limit: number;
  },
): Promise<LineRow[]> {
  const rows = (
    await tx.query(
      `SELECT id, person_id, phone_id, source, type, at, received_at, delayed, data, about_id, author_person_id, note
         FROM floor_log
        WHERE tenant_id = $1 AND at >= $2 AND at < $3
          AND ($4::uuid[] IS NULL OR person_id = ANY($4::uuid[]))
          AND ($5::boolean OR type <> 'heartbeat' OR ($7::boolean AND id IN (
                SELECT DISTINCT ON (person_id) id FROM floor_log
                 WHERE tenant_id = $1 AND type = 'heartbeat' AND at >= $2 AND at < $3
                   AND ($4::uuid[] IS NULL OR person_id = ANY($4::uuid[]))
                 ORDER BY person_id, at DESC)))
        ORDER BY at, received_at, id
        LIMIT $6`,
      [
        tenantId,
        q.from,
        q.to,
        q.personIds,
        q.heartbeats === true,
        q.limit,
        q.heartbeats === 'newest',
      ],
    )
  ).rows as Record<string, unknown>[];
  return rows.map((r) => ({
    id: r.id as string,
    personId: r.person_id as string,
    phoneId: (r.phone_id as string | null) ?? null,
    source: r.source as LineRow['source'],
    type: r.type as string,
    at: r.at as Date,
    receivedAt: r.received_at as Date,
    delayed: r.delayed as boolean,
    data: (r.data as Record<string, unknown>) ?? {},
    aboutId: (r.about_id as string | null) ?? null,
    authorPersonId: (r.author_person_id as string | null) ?? null,
    note: (r.note as string | null) ?? null,
  }));
}

/** The person whose log a line is in. */
export async function lineById(
  tx: Db,
  tenantId: string,
  id: string,
): Promise<{ personId: string } | null> {
  const row = (
    await tx.query('SELECT person_id FROM floor_log WHERE tenant_id = $1 AND id = $2', [
      tenantId,
      id,
    ])
  ).rows[0];
  return row ? { personId: row.person_id as string } : null;
}

/** How each person's last 30 days went, counted in SQL: days with a shift start, exits without code, quiet alerts. */
export async function monthCounts(
  tx: Db,
  tenantId: string,
  personId: string,
  since: Date,
): Promise<{
  daysStarted: number;
  leftWithoutCode: number;
  quietAlerts: number;
  protectionOff: number;
}> {
  const row = (
    await tx.query(
      `SELECT count(DISTINCT date_trunc('day', at)) FILTER (WHERE type = 'shift_started')::int AS days,
              count(*) FILTER (WHERE type = 'exited_without_code')::int AS left_without,
              count(*) FILTER (WHERE type = 'alert_sent' AND data->>'status' = 'quiet')::int AS quiet,
              count(*) FILTER (WHERE type = 'protection_off')::int AS protection
         FROM floor_log WHERE tenant_id = $1 AND person_id = $2 AND at >= $3`,
      [tenantId, personId, since],
    )
  ).rows[0] as Record<string, number>;
  return {
    daysStarted: row.days ?? 0,
    leftWithoutCode: row.left_without ?? 0,
    quietAlerts: row.quiet ?? 0,
    protectionOff: row.protection ?? 0,
  };
}

/**
 * Minutes a person's phone was not reporting since a moment: each "stopped reporting" alert counts from the
 * time the phone went quiet to the line that cleared it (or now, while it is still open).
 */
export async function quietMinutes(
  tx: Db,
  tenantId: string,
  personId: string,
  span: { since: Date; now: Date },
): Promise<number> {
  const row = (
    await tx.query(
      `SELECT coalesce(sum(extract(epoch FROM (coalesce(c.at, $4) - coalesce((s.data->>'since')::timestamptz, s.at)))), 0) AS secs
         FROM floor_log s
         LEFT JOIN LATERAL (
           SELECT at FROM floor_log c
            WHERE c.tenant_id = s.tenant_id AND c.person_id = s.person_id AND c.type = 'alert_cleared'
              AND c.data->>'status' = 'quiet' AND c.at > s.at
            ORDER BY c.at LIMIT 1) c ON true
        WHERE s.tenant_id = $1 AND s.person_id = $2 AND s.at >= $3
          AND s.type = 'alert_sent' AND s.data->>'status' = 'quiet'`,
      [tenantId, personId, span.since, span.now],
    )
  ).rows[0] as { secs: string | number };
  return Math.max(0, Math.round(Number(row.secs) / 60));
}

/** Alert lines (sent and cleared) since a moment, oldest first: which alerts are still open. */
export async function alertLines(
  tx: Db,
  tenantId: string,
  since: Date,
): Promise<
  { id: string; personId: string; type: string; at: Date; data: Record<string, unknown> }[]
> {
  return (
    (
      await tx.query(
        `SELECT id, person_id, type, at, data FROM floor_log
          WHERE tenant_id = $1 AND at >= $2 AND type IN ('alert_sent', 'alert_cleared')
          ORDER BY at, id`,
        [tenantId, since],
      )
    ).rows as Record<string, unknown>[]
  ).map((r) => ({
    id: r.id as string,
    personId: r.person_id as string,
    type: r.type as string,
    at: r.at as Date,
    data: (r.data as Record<string, unknown>) ?? {},
  }));
}
