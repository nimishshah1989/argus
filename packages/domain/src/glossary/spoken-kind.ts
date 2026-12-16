import { wordKey } from './normalise.js';

/** Whether a note says the machine has stopped or is still running, and the words that said so. */
export interface SpokenKind {
  readonly kind: 'stopped' | 'support' | null;
  readonly cue: string | null;
}

const keys = (list: string) => list.split(' ').map((w) => wordKey(w));

/** Words that mean stopped on their own: "बंद", "બંધ", "रुक गई", "ठप", "stop". */
const STOP = new Set(
  keys(
    'बंद बन्द બંધ band bandh stop stopped स्टॉप સ્ટોપ ठप रुक रुकी रुका अटक अटकी અટકી અટક્યું breakdown',
  ),
);
/** Words that mean running when a present-tense word follows: "चालू है", "ચાલુ છે", "चल रही". */
const RUN = new Set(keys('चालू ચાલુ chalu chal चल चलती चलता ચાલે ચાલતું running रनिंग રનિંગ'));
const RUN_AFTER = new Set(keys('है हैं छे છે che chhe hai रही रहा रहे rahi raha ज જ j'));
const PARTICLE = new Set(keys('तो તો to toh'));
const NEGATION = new Set(keys('नहीं नही ना न નથી નહીં ના nahi nahin nathi na not'));
/** "start नहीं हो रही", "on નથી થતું": a machine that will not start has stopped. */
const START = new Set(keys('start स्टार्ट સ્ટાર્ટ शुरू શરૂ on ऑन ઓન'));
/** The machine itself, as the subject of a cue: "मशीन बंद है" outranks "चिलर बंद है". */
const MACHINE = new Set(keys('मशीन મશીન machine mashin'));

interface Cue {
  kind: 'stopped' | 'support';
  at: number;
}

/** True when one of `words` sits from `range[0]` to `range[1]` words away from `at`. */
function near(
  k: readonly string[],
  at: number,
  words: ReadonlySet<string>,
  range: [number, number],
) {
  for (let i = at + range[0]; i <= at + range[1]; i++)
    if (i >= 0 && i < k.length && words.has(k[i]!)) return true;
  return false;
}

/** The cue at one word, if any. A negation just after (or, for running, just before) turns it over. */
function cueAt(k: readonly string[], at: number): Cue | null {
  const key = k[at]!;
  const after = near(k, at, NEGATION, [1, 2]);
  if (STOP.has(key)) return { kind: after ? 'support' : 'stopped', at };
  if (START.has(key) && after) return { kind: 'stopped', at };
  return RUN.has(key) ? runningCue(k, at, after) : null;
}

/** "चालू है" is running, "चालू नहीं" or "नहीं चल रहा" is stopped, a bare "चालू" says nothing. */
function runningCue(k: readonly string[], at: number, negatedAfter: boolean): Cue | null {
  if (negatedAfter || near(k, at, NEGATION, [-1, -1])) return { kind: 'stopped', at };
  // "चल तो रही है", "ચાલે તો છે": a particle may sit between.
  const next = PARTICLE.has(k[at + 1] ?? '') ? k[at + 2] : k[at + 1];
  if (RUN_AFTER.has(next ?? '') || k[at] === wordKey('running')) return { kind: 'support', at };
  return null;
}

/**
 * Reads stopped or running from a note's words. A cue about the machine itself ("मशीन चालू है") wins over one about
 * a part ("चिलर बंद है"); otherwise the first cue wins. With no cue the card asks.
 */
export function spokenKind(words: readonly string[]): SpokenKind {
  const k = words.map((w) => wordKey(w));
  const cues: Cue[] = [];
  for (let at = 0; at < k.length; at++) {
    const cue = cueAt(k, at);
    if (cue) cues.push(cue);
  }
  const chosen = cues.find((c) => near(k, c.at, MACHINE, [-3, -1])) ?? cues[0];
  return chosen ? { kind: chosen.kind, cue: words[chosen.at]! } : { kind: null, cue: null };
}
