/**
 * Postgres rejects text it cannot read as the column's type with SQLSTATE 22P02 (a uuid column given "WR-1",
 * "0" or an emoji). Before this, every such call answered 500 and logged an "unhandled error": the readiness
 * fuzzer found four routes doing it (ADR 0240). The request was wrong, not the server.
 */
const BAD_TEXT = '22P02';
/**
 * Dates Postgres cannot hold are the same kind of mistake: a bad datetime text (22007), a field out of range
 * (22008) or an offset beyond ±15:59 such as "-20:12" (22009), which the readiness fuzzer sent to tickets?since=
 * on 22 Dec and got a 500.
 */
const BAD_INPUT = new Set([BAD_TEXT, '22007', '22008', '22009']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isBadTextInput(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && BAD_INPUT.has(code);
}

/**
 * The status for a value Postgres could not read: 404 when a path id is not a uuid (an address that names nothing,
 * like a typed ticket reference), else 422 (a bad value in the query or body).
 */
export function badTextStatus(params: unknown): 404 | 422 {
  const values = Object.values((params ?? {}) as Record<string, unknown>);
  return values.some((v) => typeof v === 'string' && !UUID.test(v)) ? 404 : 422;
}
