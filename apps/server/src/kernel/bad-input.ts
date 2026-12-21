/**
 * Postgres rejects text it cannot read as the column's type with SQLSTATE 22P02 (a uuid column given "WR-1",
 * "0" or an emoji). Before this, every such call answered 500 and logged an "unhandled error": the readiness
 * fuzzer found four routes doing it (ADR 0240). The request was wrong, not the server.
 */
const BAD_TEXT = '22P02';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isBadTextInput(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === BAD_TEXT;
}

/**
 * The status for a value Postgres could not read: 404 when a path id is not a uuid (an address that names nothing,
 * like a typed ticket reference), else 422 (a bad value in the query or body).
 */
export function badTextStatus(params: unknown): 404 | 422 {
  const values = Object.values((params ?? {}) as Record<string, unknown>);
  return values.some((v) => typeof v === 'string' && !UUID.test(v)) ? 404 : 422;
}
