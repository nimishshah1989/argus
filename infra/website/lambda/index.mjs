// "Book a demo" form on the Uptimo website. CloudFront sends POST /api/interest here.
// It keeps a copy of each entry in a private bucket and emails it (SNS email subscription).
// Nothing here touches the app's servers or databases.
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';

const s3 = new S3Client({});
const sns = new SNSClient({});
const { LEADS_BUCKET, TOPIC_ARN, SITE_HOST } = process.env;

const LIMITS = { name: 120, company: 160, phone: 40, email: 160, message: 2000 };
const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  body: JSON.stringify(body),
});

export function clean(raw) {
  const out = {};
  for (const [k, max] of Object.entries(LIMITS)) {
    // Strip control characters (keep tab, newline and carriage return) from what a visitor typed.
    const keep = (ch) => ch.charCodeAt(0) >= 32 || ch === '\t' || ch === '\n' || ch === '\r';
    const v = typeof raw?.[k] === 'string' ? [...raw[k]].filter(keep).join('').trim() : '';
    out[k] = v.slice(0, max);
  }
  const errors = [];
  if (!out.name) errors.push('name');
  if (!out.company) errors.push('company');
  if (out.phone.replace(/\D/g, '').length < 10) errors.push('phone');
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) errors.push('email');
  return {
    entry: out,
    errors,
    trap: typeof raw?.website === 'string' && raw.website.trim() !== '',
  };
}

export async function handler(event) {
  const method = event?.requestContext?.http?.method;
  if (method !== 'POST') return reply(405, { ok: false });
  const origin = event.headers?.origin;
  if (origin && SITE_HOST && origin !== `https://${SITE_HOST}`) return reply(403, { ok: false });

  let raw;
  try {
    const text = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : event.body || '';
    if (text.length > 8000) return reply(413, { ok: false });
    raw = JSON.parse(text);
  } catch {
    return reply(400, { ok: false });
  }

  const { entry, errors, trap } = clean(raw);
  if (trap) return reply(200, { ok: true }); // a bot filled the hidden field: pretend it worked, keep nothing
  if (errors.length) return reply(400, { ok: false, errors });

  const at = new Date();
  const key = `entries/${at.toISOString().slice(0, 10).replaceAll('-', '/')}/${at.getTime()}-${Math.random().toString(36).slice(2, 8)}.json`;
  await s3.send(
    new PutObjectCommand({
      Bucket: LEADS_BUCKET,
      Key: key,
      ContentType: 'application/json',
      Body: JSON.stringify({ ...entry, received: at.toISOString() }, null, 2),
    }),
  );

  const when = at.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const lines = [
    'Someone asked for a demo on the Uptimo website.',
    '',
    `Name:     ${entry.name}`,
    `Company:  ${entry.company}`,
    `Phone:    ${entry.phone}`,
    `Email:    ${entry.email || '(not given)'}`,
    `When:     ${when} IST`,
    '',
    'What they would fix first:',
    entry.message || '(not given)',
    '',
    `A copy is kept in the website's private bucket as ${key}.`,
  ];
  await sns.send(
    new PublishCommand({
      TopicArn: TOPIC_ARN,
      Subject: `Uptimo demo request: ${entry.company}`.replace(/[\r\n]/g, ' ').slice(0, 99),
      Message: lines.join('\n'),
    }),
  );
  return reply(200, { ok: true });
}
