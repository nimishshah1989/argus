import { createHash, createHmac } from 'node:crypto';

/**
 * AWS Signature Version 4 for one request (ADR 0383): the online lookup signs its Bedrock calls with an access key,
 * because the organisation's region rule denies Bedrock API keys (bearer tokens) in the United States, where Web
 * Grounding runs. Written from AWS's "Create a signed AWS API request" steps; no SDK.
 */
export interface Credentials {
  accessKeyId: string;
  secretAccessKey: string;
}

const sha256 = (data: string): string => createHash('sha256').update(data, 'utf8').digest('hex');
const hmac = (key: Buffer | string, data: string): Buffer =>
  createHmac('sha256', key).update(data, 'utf8').digest();

/** RFC 3986 encoding, as SigV4 wants: everything but letters, digits and -_.~ is percent-encoded. */
const encode = (text: string): string =>
  encodeURIComponent(text).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/** The path as signed: each segment, as sent, encoded once more (every service but S3 signs it that way). */
const canonicalPath = (path: string): string =>
  path
    .split('/')
    .map((segment) => encode(segment))
    .join('/') || '/';

const canonicalQuery = (url: URL): string =>
  [...url.searchParams.entries()]
    .map(([k, v]) => [encode(k), encode(v)] as const)
    .sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : 1) : a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

/** `20261230T051500Z` and `20261230` for the request's moment. */
function stamps(now: Date): { amzDate: string; day: string } {
  const amzDate = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
  return { amzDate, day: amzDate.slice(0, 8) };
}

/**
 * The headers to add to a request: `x-amz-date` and `authorization`. `headers` are the ones the request sends that
 * should be signed (lower-case names); `host` is always signed.
 */
export function signV4(request: {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string;
  region: string;
  service: string;
  credentials: Credentials;
  now: Date;
}): Record<string, string> {
  const url = new URL(request.url);
  const { amzDate, day } = stamps(request.now);
  const all: Record<string, string> = { ...request.headers, host: url.host, 'x-amz-date': amzDate };
  const names = Object.keys(all)
    .map((n) => n.toLowerCase())
    .sort();
  const lower = Object.fromEntries(Object.entries(all).map(([k, v]) => [k.toLowerCase(), v]));
  const canonicalHeaders = names
    .map((n) => `${n}:${lower[n]!.trim().replace(/\s+/g, ' ')}\n`)
    .join('');
  const signedHeaders = names.join(';');
  const canonicalRequest = [
    request.method,
    canonicalPath(url.pathname),
    canonicalQuery(url),
    canonicalHeaders,
    signedHeaders,
    sha256(request.body),
  ].join('\n');
  const scope = `${day}/${request.region}/${request.service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n');
  const kDate = hmac(`AWS4${request.credentials.secretAccessKey}`, day);
  const kSigning = hmac(hmac(hmac(kDate, request.region), request.service), 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(toSign, 'utf8').digest('hex');
  return {
    'x-amz-date': amzDate,
    authorization: `AWS4-HMAC-SHA256 Credential=${request.credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}
