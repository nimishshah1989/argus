/**
 * A manual passage as a mechanic reads it (ADR 0166), shared by the server (what the AI is given) and the screens
 * (what is shown): the English half of a bilingual row, scan marks dropped, an alarm row split into its title, cause
 * and numbered steps. Codes and numbers are never changed: only marks around them go.
 */

// Chinese (and Japanese/Korean) letters and their full-width punctuation: the plant reads the English half.
const CJK = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]+/gu;

/** True when the text holds Chinese, Japanese or Korean letters. */
export const hasCjk = (text: string): boolean => new RegExp(CJK.source, 'u').test(text);

/** Scan marks that are never part of a code: a degree sign read for a full stop, stray or unpaired quotes. */
function tidy(text: string): string {
  let t = text
    .replace(/°/g, ' ')
    .replace(/(\p{L})'(?=\s|$)/gu, '$1')
    .replace(/"\s*([^"\n]{1,40}?)\s*"/g, ' "$1" ');
  // A quote left without its pair is a scan mark.
  // Between a value and a signal ('1"X15.0') it leaves a space, so the two stay apart.
  if ((t.match(/"/g)?.length ?? 0) % 2 === 1)
    t = t.replace(/(?<=\p{L})"|"(?=\p{L})/u, (_m, at: number) =>
      /\d/.test(t[at - 1] ?? '') ? ' ' : '',
    );
  return t
    .replace(/[ \t]+/g, ' ')
    .replace(/\s+([.,;:)])/g, '$1')
    .trim();
}

/**
 * The English of a passage: no Chinese, no table bars, a cell the table repeated said once, no heading marks. A
 * passage with no English at all is kept as read.
 */
export function englishOf(text: string): string {
  const latin = text.replace(CJK, ' ');
  if (!/[A-Za-z]{3}/.test(latin)) return text.trim();
  const seen = new Set<string>();
  return latin
    .split(/\s*\|\s*/)
    .map((part) =>
      tidy(
        part
          .replace(/^#+\s*/gm, '')
          .replace(/^[\s:-]+$/gm, '')
          .replace(/\s*\n\s*/g, '\n'),
      ),
    )
    .filter((part) => /[A-Za-z0-9]/.test(part))
    .filter((part) => {
      const key = part.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join('\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export interface AlarmParts {
  /** The alarm number as the manual writes it: "2029". */
  code: string;
  /** Its name in sentence case: "Pallet clamp time out". */
  title: string;
  /** The manual's cause, or null when the row has none that reads cleanly. */
  cause: string | null;
  /** The manual's steps, in order; empty when they could not be split cleanly. */
  steps: string[];
}

/** An alarm number, its name, and the bit it sets: "2029 PALLET CLAMP TIME OUT A(9.5)", "1010 T CODE NO. >TOTAL (A0.2)". */
const ALARM_HEAD =
  /^\s*((?:[A-Z]{2,3})?\d{3,5})\s+(.*?)\s*(?:\(\s?[A-Z]\s?\d{1,4}\s?\.\s?\d\s?\)|[A-Z]\(\d{1,4}\.\d\)|(?=Causes?\s*\(?s?\)?\s*:))/;
const CAUSE = /Causes?\s*\(?s?\)?\s*:/i;
/** The Chinese half's "what to do" label, and the Latin mark it leaves so the cause can stop there. */
const ZH_STEPS = /處理方式\s*[:：]?/gu;
const ZH_MARK = 'ZHSTEPS:';
const FIX = /Troubleshooting\s*:/i;
const MARKER = /(?:^|\s)\d{1,2}\s*[.:：](?!\d)\s*/;
const GROUP = /(\d{2,3}\s*TOOLS\s*:?)/i;
/** A signal with its state, as a cause names it: "(X2.1≠1)", "X16.5". */
const SIGNAL_STATE = /\(?[XYFGR]\s?\d{1,4}\s?\.\s?\d\s?(?:[≠=]\s?[01])?\)?/g;

const letters = (s: string): number => s.match(/\p{L}/gu)?.length ?? 0;

/** "PALLET CLAMP TIME OUT" as "Pallet clamp time out"; a short name (ATC, PMC) or a word with a digit keeps its case. */
function sentence(text: string): string {
  if (/[a-z]/.test(text)) return text;
  const words = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) =>
      /\d/.test(w) ||
      /^(ATC|APC|NC|PMC|CNC|PLC|CRT|MDI|AUTO|RESET|ON|OFF)$/.test(w.replace(/\W/g, ''))
        ? w
        : w.toLowerCase(),
    );
  const first = words[0] ?? '';
  words[0] = first.charAt(0).toUpperCase() + first.slice(1);
  return words.join(' ');
}

/** "1.Check A 2.Press B" as ["Check A", "Press B"]; numbering the Chinese half left empty ("1. 2.") is dropped. */
function numbered(text: string): { before: string; steps: string[] } {
  const groups = text.split(GROUP);
  const before: string[] = [];
  const steps: string[] = [];
  let label = '';
  for (const part of groups) {
    if (GROUP.test(part)) {
      label = `${part.replace(/\s*TOOLS\s*:?/i, ' tools')}: `;
      continue;
    }
    const pieces = part.split(new RegExp(MARKER.source, 'g'));
    pieces.forEach((piece, i) => {
      const clean = tidy(piece).replace(/[。.;,\s]+$/u, '');
      if (letters(clean) < 4 || !/\p{L}{2,}\W+\p{L}{2,}/u.test(clean)) return;
      if (i === 0 && label === '') before.push(clean);
      else steps.push(label + sentence(clean));
    });
  }
  return { before: before.join(' '), steps };
}

/** The cause up to the first empty numbering the Chinese half left, with any signal state that came after it. */
function causeOf(raw: string): string | null {
  const marker = MARKER.exec(raw);
  const group = GROUP.exec(raw);
  const cut = group && (!marker || group.index < marker.index) ? group : marker;
  // Key names left over where the Chinese around them was dropped ('... detected (X16.7=1); "RESET" "RESET"').
  const head = tidy(cut ? raw.slice(0, cut.index) : raw)
    .replace(/(?:[\s;,]*"[A-Z/ ]{2,12}"){2,}[\s;,]*$/u, '')
    .replace(/[。.;\s]+$/u, '');
  // Several causes, numbered: "1.Any EMERGENCY STOP button is pressed (X1008.4=0). 2.Hardware limit overtravel".
  if (letters(head) < 4) {
    // An item that is only key names ('"RESET" "RESET"', where the Chinese around them was dropped) is not a cause.
    const listed = numbered(raw)
      .steps.filter(clean)
      .filter((c) => letters(c.replace(/"[^"]*"/g, '')) > 0);
    return listed.length > 0 ? listed.join('; ') : null;
  }
  const later = cut ? [...raw.slice(cut.index).matchAll(SIGNAL_STATE)].map((m) => m[0].trim()) : [];
  const has = (c: string) => head.replace(/\s/g, '').includes(c.replace(/[\s()]/g, ''));
  const extra = [...new Set(later.filter((c) => /\d\s?\.\s?\d/.test(c) && !has(c)))];
  return [sentence(head), ...extra].join(' ');
}

/** A split that still holds another alarm or a heading was not clean. */
const clean = (s: string): boolean =>
  !s.includes(ZH_MARK) &&
  !CAUSE.test(s) &&
  !FIX.test(s) &&
  !/\b\d{4}\s+[A-Z]{3,}\s+[A-Z]{3,}/.test(s);

/**
 * An alarm row split into title, cause and steps, or null when it is not one alarm row. The title is the alarm number
 * and its name in capitals; "Cause(s):" and "Troubleshooting:" mark the rest. A row whose parts cannot be split
 * cleanly gives its title alone.
 */
export function alarmParts(text: string): AlarmParts | null {
  // The Chinese half's steps label ends the cause even after the Chinese itself is dropped; a step that names a
  // magazine size ("1.80TOOL Check ...") keeps its number.
  const marked = text.replace(ZH_STEPS, ` ${ZH_MARK} `);
  const flat = englishOf(marked)
    .replace(/\n/g, ' ')
    .replace(/(^|[\s:])(\d{1,2})\s*\.\s*(\d{2,3})\s*TOOLS?\b\s*:?/gi, '$1$2. ($3-tool magazine) ');
  const head = ALARM_HEAD.exec(flat);
  if (!head) return null;
  const { cause, steps } = bodyOf(flat.slice(head[0].length));
  const ok = [cause ?? '', ...steps].every(clean);
  return {
    code: head[1]!,
    title: titleOf(head[2] ?? ''),
    cause: ok ? cause : null,
    steps: ok ? steps : [],
  };
}

/** The alarm's name in sentence case, or "" when the row gives none. */
function titleOf(raw: string): string {
  const name = /^[A-Z0-9][A-Z0-9 .,/&>'"()-]*/.exec(raw)?.[0] ?? '';
  return letters(name) >= 3 ? sentence(tidy(name).replace(/[\s.,]+$/, '')) : '';
}

/** The text between "Cause(s):" and "Troubleshooting:", or "" when the row has no cause first. */
function causePart(rest: string, fix: RegExpExecArray | null): string {
  const cause = CAUSE.exec(rest);
  if (!cause || (fix && fix.index < cause.index)) return '';
  const end = fix?.index ?? rest.length;
  const zh = rest.indexOf(ZH_MARK, cause.index);
  return rest.slice(cause.index + cause[0].length, zh >= 0 && zh < end ? zh : end);
}

/** A numbered line that starts with an action word: "1. Check ...", "2: Press RESET ...". */
const ACTION_ITEM =
  /(?:^|\s)\d{1,2}\s*[.:：](?!\d)\s*(?:please\s+)?(?:check|confirm|inspect|verify|test|measure|replace|change|adjust|clean|press|reset|turn|tighten|re-?tighten|loosen|make sure|ensure|lubricate|grease|fill|refill|top up|release|move|rotate|jog|set|repair|correct|restart|remove|install|reinstall|reconnect|reseat|refit|re-?check|drain|switch|open|close|push|pull|wait|call|contact|refer|execute|run|use|add|supply)\b/i;

/** What follows the title: the text after "Cause(s):" and the steps after "Troubleshooting:". */
function bodyOf(rest: string): { cause: string | null; steps: string[] } {
  const fix = FIX.exec(rest);
  const causeAll = causePart(rest, fix);
  // Many alarm tables give no steps label: the numbered lines after the cause that say what to do are the steps.
  const act = fix ? null : ACTION_ITEM.exec(causeAll);
  if (act) {
    const steps = numbered(causeAll.slice(act.index)).steps;
    if (steps.length > 0) return { cause: causeOf(causeAll.slice(0, act.index)), steps };
  }
  const causeRaw = causeAll;
  const after = fix ? numbered(rest.slice(fix.index + fix[0].length)) : { before: '', steps: [] };
  const lead = letters(after.before) >= 4 ? after.before : '';
  const causeText = causeOf(causeRaw) ?? (lead ? causeOf(lead) : null);
  // Steps written as one sentence, without numbers, are one step.
  const steps =
    after.steps.length === 0 && lead && causeRaw.trim() !== '' ? [sentence(lead)] : after.steps;
  return { cause: causeText, steps };
}

/** The passage as plain lines for the AI and for a mechanic: an alarm row as title, cause and numbered steps. */
export function plainPassage(text: string): string {
  const alarm = alarmParts(text);
  if (!alarm) return englishOf(text);
  return [
    alarm.title ? `Alarm ${alarm.code}: ${alarm.title}` : `Alarm ${alarm.code}`,
    ...(alarm.cause ? [`Cause: ${alarm.cause}`] : []),
    ...(alarm.steps.length > 0
      ? ['What to do:', ...alarm.steps.map((s, i) => `${i + 1}. ${s}`)]
      : []),
  ].join('\n');
}

/**
 * How much of a passage reads as words: the share of its tokens that are words of three letters or more. A scan read
 * badly ("T.S. IVEL F0 ,; 1:") scores low and is not offered on its own.
 */
export function wordShare(text: string): number {
  const tokens = englishOf(text).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 0;
  return tokens.filter((t) => /^\p{L}{3,}[.,:;)]?$/u.test(t)).length / tokens.length;
}
