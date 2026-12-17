/**
 * Scores speech-to-text and the voice-note card on real recordings (ADR 0175). Not run in CI: it calls Sarvam.
 *
 *   SARVAM_API_KEY=... pnpm exec tsx tools/voice-eval.ts <folder>
 *
 * <folder>/notes.json lists the recordings: [{ "file": "a.ogg", "lang": "hi-IN", "said": "what was really said",
 * "machine": "VC-22", "kind": "stopped", "terms": ["coolant"] }]; every field but file and lang is optional and
 * scored only when given. Machines come from packages/domain/test/fixtures/voice-notes.json unless <folder>/
 * machines.txt lists codes. Each note is read three ways (no hints, glossary hints, glossary + machine codes) so the
 * hint list can be chosen by measurement. Results go to <folder>/results.json; nothing is stored anywhere else.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { DEFAULT_GLOSSARY, readNote, wordKey } from '../packages/domain/src/glossary/index.js';
import { createSarvamProvider } from '../apps/server/src/modules/ai/speech/sarvam.js';

interface Note {
  file: string;
  lang: 'gu-IN' | 'hi-IN' | 'en-IN';
  said?: string;
  machine?: string | null;
  kind?: 'stopped' | 'support' | null;
  terms?: string[];
}

interface Row {
  file: string;
  hint: string;
  heard: string;
  english: string | null;
  wer?: number;
  cer?: number;
  machine: boolean | null;
  kind: boolean | null;
  terms: boolean | null;
}

const MIME: Record<string, string> = {
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.webm': 'audio/webm',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.wav': 'audio/wav',
};

/** Edit distance over tokens (words or characters), for WER and CER. */
function distance(a: readonly string[], b: readonly string[]): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length]!;
}

/** Compared after reading both into the same letters, so "कूलेंट" and "coolant"-style script swaps count once. */
const tokens = (text: string) =>
  text
    .split(/[\s,.!?।]+/u)
    .filter(Boolean)
    .map((w) => wordKey(w));

function rates(heard: string, said: string) {
  const ref = tokens(said);
  const hyp = tokens(heard);
  const chars = (t: string[]) => [...t.join(' ')];
  return {
    wer: distance(hyp, ref) / Math.max(1, ref.length),
    cer: distance(chars(hyp), chars(ref)) / Math.max(1, chars(ref).length),
  };
}

function machinesOf(folder: string): { id: string; code: string }[] {
  let codes: string[];
  try {
    codes = readFileSync(join(folder, 'machines.txt'), 'utf8').split(/\s+/).filter(Boolean);
  } catch {
    const fixture = JSON.parse(
      readFileSync('packages/domain/test/fixtures/voice-notes.json', 'utf8'),
    ) as { machines: string };
    codes = fixture.machines.split(' ');
  }
  return codes.map((code) => ({ id: code, code }));
}

async function main(): Promise<void> {
  const folder = process.argv[2];
  const apiKey = process.env.SARVAM_API_KEY ?? process.env.SARAVAM_API_KEY;
  if (!folder || !apiKey)
    throw new Error('Usage: SARVAM_API_KEY=... tsx tools/voice-eval.ts <folder>');
  const notes = JSON.parse(readFileSync(join(folder, 'notes.json'), 'utf8')) as Note[];
  const machines = machinesOf(folder);
  const glossary: string[] = [...DEFAULT_GLOSSARY.terms].slice(0, 50);
  const hints: Record<string, string[]> = {
    none: [],
    glossary,
    'glossary+machines': [...machines.map((m) => m.code).slice(0, 25), ...glossary].slice(0, 50),
  };
  const provider = createSarvamProvider({ apiKey, timeoutMs: 30_000 });
  const rows: Row[] = [];
  for (const note of notes) {
    const audio = readFileSync(join(folder, note.file));
    const mime = MIME[extname(note.file).toLowerCase()];
    if (!mime) throw new Error(`${note.file}: use ogg, opus, webm, m4a or wav`);
    for (const [hint, keyTerms] of Object.entries(hints)) {
      const result = await provider.transcribe({ audio, mime, lang: note.lang, keyTerms });
      const card = readNote(result.heard, machines);
      rows.push({
        file: note.file,
        hint,
        heard: result.heard,
        english: result.english,
        ...(note.said ? rates(result.heard, note.said) : {}),
        machine: note.machine === undefined ? null : card.machine.id === note.machine,
        kind: note.kind === undefined ? null : card.kind.kind === note.kind,
        terms: note.terms === undefined ? null : note.terms.every((t) => card.terms.includes(t)),
      });
    }
  }
  writeFileSync(join(folder, 'results.json'), JSON.stringify(rows, null, 2));
  for (const hint of Object.keys(hints)) {
    const mine = rows.filter((r) => r.hint === hint);
    const mean = (f: (r: Row) => number | undefined) => {
      const v = mine.map(f).filter((x): x is number => x !== undefined);
      return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(3) : '-';
    };
    const share = (k: 'machine' | 'kind' | 'terms') => {
      const v = mine.map((r) => r[k]).filter((x) => x !== null);
      return v.length ? `${v.filter(Boolean).length}/${v.length}` : '-';
    };
    console.info(
      `${hint.padEnd(18)} WER ${mean((r) => r.wer)}  CER ${mean((r) => r.cer)}  machine ${share('machine')}  kind ${share('kind')}  terms ${share('terms')}`,
    );
  }
}

await main();
