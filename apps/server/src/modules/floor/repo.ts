import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** Floor Mode's own tables (ADR 0340): floor_phone, floor_log, floor_key. Every call runs inside `withTenant`. */

// ---- Keys ----

export interface KeyRow {
  version: number;
  secret: string;
  madeAt: Date;
}

/** The newest key and the one before it, newest first. */
export async function newestKeys(tx: Db, tenantId: string): Promise<KeyRow[]> {
  const rows = (
    await tx.query(
      `SELECT version, secret, made_at FROM floor_key WHERE tenant_id = $1 ORDER BY version DESC LIMIT 2`,
      [tenantId],
    )
  ).rows as { version: number; secret: string; made_at: Date }[];
  return rows.map((r) => ({ version: r.version, secret: r.secret, madeAt: r.made_at }));
}

/** Adds the next version; two writers at once fail one of them on the unique version. */
export async function insertKey(
  tx: Db,
  tenantId: string,
  secret: string,
  madeBy: string | null,
): Promise<KeyRow> {
  const row = (
    await tx.query(
      `INSERT INTO floor_key (tenant_id, version, secret, made_by_person_id)
       SELECT $1, COALESCE(max(version), 0) + 1, $2, $3 FROM floor_key WHERE tenant_id = $1
       RETURNING version, secret, made_at`,
      [tenantId, secret, madeBy],
    )
  ).rows[0] as { version: number; secret: string; made_at: Date };
  return { version: row.version, secret: row.secret, madeAt: row.made_at };
}

// ---- Phones and code screens ----

export interface PhoneRow {
  id: string;
  kind: 'phone' | 'screen';
  personId: string | null;
  label: string | null;
  status: 'pending' | 'linked' | 'unlinked';
  installId: string | null;
  model: string | null;
  android: string | null;
  appVersion: string | null;
  screens: number | null;
  linkedAt: Date | null;
  unlinkedAt: Date | null;
  unlinkReason: string | null;
  madeByPersonId: string | null;
  pairExpiresAt: Date | null;
  lastSeenAt: Date | null;
  lastBattery: number | null;
  lastCharging: boolean | null;
  lastNetwork: string | null;
  lastMode: string | null;
  clockOffsetS: number | null;
}

const PHONE_COLUMNS = `id, kind, person_id, label, status, install_id, model, android, app_version, screens,
  linked_at, unlinked_at, unlink_reason, made_by_person_id, pair_expires_at, last_seen_at, last_battery,
  last_charging, last_network, last_mode, clock_offset_s`;

/** A column that may be NULL. */
const n = <T>(x: unknown): T | null => (x ?? null) as T | null;

function phoneOf(r: Record<string, unknown>): PhoneRow {
  return {
    id: r.id as string,
    kind: r.kind as PhoneRow['kind'],
    personId: n<string>(r.person_id),
    label: n<string>(r.label),
    status: r.status as PhoneRow['status'],
    installId: n<string>(r.install_id),
    model: n<string>(r.model),
    android: n<string>(r.android),
    appVersion: n<string>(r.app_version),
    screens: n<number>(r.screens),
    linkedAt: n<Date>(r.linked_at),
    unlinkedAt: n<Date>(r.unlinked_at),
    unlinkReason: n<string>(r.unlink_reason),
    madeByPersonId: n<string>(r.made_by_person_id),
    pairExpiresAt: n<Date>(r.pair_expires_at),
    lastSeenAt: n<Date>(r.last_seen_at),
    lastBattery: n<number>(r.last_battery),
    lastCharging: n<boolean>(r.last_charging),
    lastNetwork: n<string>(r.last_network),
    lastMode: n<string>(r.last_mode),
    clockOffsetS: n<number>(r.clock_offset_s),
  };
}

export async function insertPending(
  tx: Db,
  want: {
    tenantId: string;
    kind: 'phone' | 'screen';
    personId: string | null;
    label: string | null;
    codeHash: string;
    expiresAt: Date;
    madeBy: string | null;
  },
): Promise<PhoneRow> {
  // An unused code made earlier for the same person or screen name stops working: only the newest QR links.
  await tx.query(
    `UPDATE floor_phone SET status = 'unlinked', unlinked_at = now(), updated_at = now()
      WHERE tenant_id = $1 AND status = 'pending' AND kind = $2
        AND (person_id = $3 OR (person_id IS NULL AND $3::uuid IS NULL AND label = $4))`,
    [want.tenantId, want.kind, want.personId, want.label],
  );
  const row = (
    await tx.query(
      `INSERT INTO floor_phone (tenant_id, kind, person_id, label, status, pair_code_hash, pair_expires_at, made_by_person_id)
       VALUES ($1, $2, $3, $4, 'pending', $5, $6, $7) RETURNING ${PHONE_COLUMNS}`,
      [
        want.tenantId,
        want.kind,
        want.personId,
        want.label,
        want.codeHash,
        want.expiresAt,
        want.madeBy,
      ],
    )
  ).rows[0];
  return phoneOf(row);
}

/** The pending row a code names, locked for the link; null when no code matches. */
export async function pendingByCode(
  tx: Db,
  tenantId: string,
  codeHash: string,
): Promise<PhoneRow | null> {
  const row = (
    await tx.query(
      `SELECT ${PHONE_COLUMNS} FROM floor_phone
        WHERE tenant_id = $1 AND status = 'pending' AND pair_code_hash = $2 FOR UPDATE`,
      [tenantId, codeHash],
    )
  ).rows[0];
  return row ? phoneOf(row) : null;
}

/** Unlinks the person's other linked phones (a new phone replaces the old); answers their ids. */
export async function unlinkOthers(
  tx: Db,
  tenantId: string,
  personId: string,
  exceptId: string,
): Promise<string[]> {
  return (
    await tx.query(
      `UPDATE floor_phone SET status = 'unlinked', unlinked_at = now(), unlink_reason = 'replaced',
              token_hash = NULL, updated_at = now()
        WHERE tenant_id = $1 AND person_id = $2 AND kind = 'phone' AND status = 'linked' AND id <> $3
        RETURNING id`,
      [tenantId, personId, exceptId],
    )
  ).rows.map((r) => r.id as string);
}

export async function linkPending(
  tx: Db,
  tenantId: string,
  id: string,
  f: {
    tokenHash: string;
    installId: string | null;
    model: string | null;
    android: string | null;
    appVersion: string | null;
    screens: number | null;
    now: Date;
  },
): Promise<PhoneRow> {
  const row = (
    await tx.query(
      `UPDATE floor_phone SET status = 'linked', token_hash = $3, pair_code_hash = NULL, linked_at = $8,
              install_id = $4, model = $5, android = $6, app_version = $7, screens = $9, last_seen_at = $8,
              updated_at = now()
        WHERE tenant_id = $1 AND id = $2 AND status = 'pending' RETURNING ${PHONE_COLUMNS}`,
      [tenantId, id, f.tokenHash, f.installId, f.model, f.android, f.appVersion, f.now, f.screens],
    )
  ).rows[0];
  return phoneOf(row);
}

/** The linked phone or screen a device token belongs to. */
export async function linkedByToken(
  tx: Db,
  tenantId: string,
  tokenHash: string,
): Promise<PhoneRow | null> {
  const row = (
    await tx.query(
      `SELECT ${PHONE_COLUMNS} FROM floor_phone
        WHERE tenant_id = $1 AND token_hash = $2 AND status = 'linked'`,
      [tenantId, tokenHash],
    )
  ).rows[0];
  return row ? phoneOf(row) : null;
}

export async function phoneById(tx: Db, tenantId: string, id: string): Promise<PhoneRow | null> {
  const row = (
    await tx.query(`SELECT ${PHONE_COLUMNS} FROM floor_phone WHERE tenant_id = $1 AND id = $2`, [
      tenantId,
      id,
    ])
  ).rows[0];
  return row ? phoneOf(row) : null;
}

export async function unlink(
  tx: Db,
  tenantId: string,
  id: string,
  by: { personId: string | null; reason: 'hr' | 'person_left' },
): Promise<PhoneRow | null> {
  const row = (
    await tx.query(
      `UPDATE floor_phone SET status = 'unlinked', unlinked_at = now(), unlinked_by_person_id = $3,
              unlink_reason = $4, token_hash = NULL, pair_code_hash = NULL, updated_at = now()
        WHERE tenant_id = $1 AND id = $2 AND status <> 'unlinked' RETURNING ${PHONE_COLUMNS}`,
      [tenantId, id, by.personId, by.reason],
    )
  ).rows[0];
  return row ? phoneOf(row) : null;
}

/** What a batch said about the phone now. Fields left undefined keep their value. */
export async function touchPhone(
  tx: Db,
  tenantId: string,
  id: string,
  f: {
    seenAt: Date;
    battery?: number;
    charging?: boolean;
    network?: string;
    mode?: string;
    clockOffsetS: number | null | undefined;
    android?: string;
    model?: string;
    screens?: number;
    appVersion?: string;
  },
): Promise<void> {
  await tx.query(
    `UPDATE floor_phone SET last_seen_at = GREATEST(last_seen_at, $3),
            last_battery = COALESCE($4, last_battery), last_charging = COALESCE($5, last_charging),
            last_network = COALESCE($6, last_network), last_mode = COALESCE($7, last_mode),
            clock_offset_s = CASE WHEN $8::boolean THEN $9::integer ELSE clock_offset_s END,
            android = COALESCE($10, android), model = COALESCE($11, model), screens = COALESCE($12, screens),
            app_version = COALESCE($13, app_version), updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [
      tenantId,
      id,
      f.seenAt,
      f.battery ?? null,
      f.charging ?? null,
      f.network ?? null,
      f.mode ?? null,
      f.clockOffsetS !== undefined,
      f.clockOffsetS ?? null,
      f.android ?? null,
      f.model ?? null,
      f.screens ?? null,
      f.appVersion ?? null,
    ],
  );
}

/** Every linked phone (not screens). */
export async function linkedPhones(tx: Db, tenantId: string): Promise<PhoneRow[]> {
  return (
    await tx.query(
      `SELECT ${PHONE_COLUMNS} FROM floor_phone
        WHERE tenant_id = $1 AND kind = 'phone' AND status = 'linked' ORDER BY linked_at`,
      [tenantId],
    )
  ).rows.map(phoneOf);
}

/** A person's phones, newest first: the linked one and the ones before it. */
export async function phonesOfPerson(
  tx: Db,
  tenantId: string,
  personId: string,
): Promise<PhoneRow[]> {
  return (
    await tx.query(
      `SELECT ${PHONE_COLUMNS} FROM floor_phone
        WHERE tenant_id = $1 AND person_id = $2 AND status <> 'pending'
        ORDER BY linked_at DESC NULLS LAST LIMIT 20`,
      [tenantId, personId],
    )
  ).rows.map(phoneOf);
}

export async function linkedScreens(tx: Db, tenantId: string): Promise<PhoneRow[]> {
  return (
    await tx.query(
      `SELECT ${PHONE_COLUMNS} FROM floor_phone
        WHERE tenant_id = $1 AND kind = 'screen' AND status = 'linked' ORDER BY label`,
      [tenantId],
    )
  ).rows.map(phoneOf);
}

/** How many installs a person's phones reported (a reinstall gives a new install id). */
export async function installCount(tx: Db, tenantId: string, personId: string): Promise<number> {
  const row = (
    await tx.query(
      `SELECT count(DISTINCT install_id)::int AS n FROM floor_phone
        WHERE tenant_id = $1 AND person_id = $2 AND install_id IS NOT NULL`,
      [tenantId, personId],
    )
  ).rows[0];
  return (row?.n as number) ?? 0;
}

export * from './repo/log.js';
