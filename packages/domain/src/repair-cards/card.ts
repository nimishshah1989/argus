/**
 * A manual's alarm row as a repair card (ADR 0167): what the alarm means, the conditions that raise it, and the steps,
 * each step with a power state, role and hazard that a person sets before the card is shown step by step. Pure rules:
 * the reading job builds a card, the screens ask `visibleCard` what a person may see.
 */

/** The power states a person may set on a step, safest first: the order a check screen lists them in. */
export const POWER_STATES = ['locked_out', 'powered_guards_closed', 'powered_guard_open'] as const;
export type PowerState = (typeof POWER_STATES)[number];
export const CARD_ROLES = ['fitter', 'electrician'] as const;
export type CardRole = (typeof CARD_ROLES)[number];
export type CardLang = 'en' | 'zh';
export type CardStatus = 'read' | 'checked' | 'blocked';
export type BlockReason =
  'codes_unsure' | 'sign_unsure' | 'restricted' | 'interlock' | 'wrong_reported';

/** A signal as a line names it: X20.1 expected = 1. A value the scan dropped is unknown (null), never 1. */
export interface SignalExpect {
  code: string;
  sign: '=' | '≠' | null;
  value: 0 | 1 | null;
}

export interface CardLine {
  text: string;
  /** The magazine or variant the line is for, as the manual groups it: "40 tools". */
  group: string | null;
  lang: CardLang;
  /** True when the line was translated by us (from the Chinese half), not written in English by the maker. */
  translated: boolean;
  signals: SignalExpect[];
}

export interface CardStep extends CardLine {
  power: PowerState | null;
  role: CardRole | null;
  hazard: string | null;
}

export interface AlarmCard {
  version: 1;
  code: string;
  title: string;
  /** The manual's cause in one line, or null. */
  meaning: string | null;
  meaningSignals: SignalExpect[];
  conditions: CardLine[];
  steps: CardStep[];
  page: number | null;
}

/** An alarm row as `alarmParts` (packages/shared/src/manual-text.ts) splits it. */
export interface AlarmRow {
  code: string;
  title: string;
  cause: string | null;
  steps: string[];
}

const SIGNAL = /(?<![A-Z0-9])([XYFGR])\s?(\d{1,4})\s?\.\s?(\d)(?![0-9A-Z])/g;
const JOIN = /^\s*[=≠]\s*$/;
const VALUE = /^\s*([=≠])\s*"?([01])"?(?![0-9.])/;

/** Every signal a line names, each chain ("X20.1=X20.2=1") sharing its last sign and value. */
export function signalsIn(text: string): SignalExpect[] {
  const found = [...text.toUpperCase().matchAll(SIGNAL)].map((m) => ({
    code: `${m[1]}${Number(m[2])}.${m[3]}`,
    start: m.index,
    end: m.index + m[0].length,
  }));
  const out: SignalExpect[] = [];
  let chain: typeof found = [];
  const flush = (after: string) => {
    if (chain.length === 0) return;
    const v = VALUE.exec(after);
    const sign = v ? (v[1] as '=' | '≠') : null;
    const value = v ? (Number(v[2]) as 0 | 1) : null;
    for (const s of chain) out.push({ code: s.code, sign, value });
    chain = [];
  };
  const upper = text.toUpperCase();
  found.forEach((s, i) => {
    chain.push(s);
    const next = found[i + 1];
    const gap = upper.slice(s.end, next?.start ?? upper.length);
    if (!next || !JOIN.test(gap)) flush(gap);
  });
  return out;
}

// "40 tools: ..." as the manual writes it, or "(40-tool magazine) ..." as alarmParts rewrites a numbered step.
const GROUP = /^\s*(?:(\d{2,3})\s*tools?\s*:|\((\d{2,3})-tool magazine\))\s*/i;
/** A line that tells someone to do something starts with what to do. */
const ACTION =
  /^(?:please\s+)?(check|confirm|inspect|replace|change|adjust|clean|press|reset|turn|tighten|loosen|measure|make sure|ensure|lubricate|grease|release|move|set|repair|restart|remove|install|verify|call|contact|open|refill|fill|top up|test|bypass|jumper|drain|switch|power|reconnect|reinstall|reseat|refit|re-?tighten|re-?check|wait|rotate|push|pull|jog|manually|use|correct|add|supply|increase|decrease|modify)\b/i;

function line(text: string, lang: CardLang, translated: boolean): CardLine {
  const g = GROUP.exec(text);
  const body = (g ? text.slice(g[0].length) : text).trim();
  return {
    text: body,
    group: g ? `${g[1] ?? g[2]} tools` : null,
    lang,
    translated,
    signals: signalsIn(body),
  };
}

const step = (l: CardLine): CardStep => ({ ...l, power: null, role: null, hazard: null });

/**
 * The card for one alarm row. `translated` holds lines the English half lacks, translated from the Chinese half; they
 * are added after the maker's own lines and marked. A line describing a state is a condition; an instruction is a step.
 */
export function cardFromAlarm(
  row: AlarmRow,
  opts: { page: number | null; translated?: readonly string[] },
): AlarmCard {
  const lines = [
    ...row.steps.map((t) => line(t, 'en', false)),
    ...(opts.translated ?? []).map((t) => line(t, 'zh', true)),
  ].filter((l) => l.text !== '');
  const isAction = (l: CardLine) => ACTION.test(l.text);
  return {
    version: 1,
    code: row.code,
    title: row.title,
    meaning: row.cause,
    meaningSignals: row.cause ? signalsIn(row.cause) : [],
    conditions: lines.filter((l) => !isAction(l)),
    steps: lines.filter(isAction).map(step),
    page: opts.page,
  };
}

/** True when a person has set power state, role and hazard on every step (a card with no steps has nothing to set). */
export function isChecked(card: AlarmCard): boolean {
  return card.steps.every(
    (s) => s.power !== null && s.role !== null && (s.hazard ?? '').trim() !== '',
  );
}

// Kept in step with apps/server/src/modules/ai/manuals/safety.ts (ADR 0166): a guard named with a word that switches it
// off. The domain package cannot import the server; both err on the side of withholding.
const GUARD =
  /\b(interlock|inter-lock|door switch|door|guard|safety|light curtain|overtravel|over travel|over-travel|limit switch|emergency stop|e-stop)\b/i;
const SWITCH_OFF =
  /\b(disable[ds]?|disabling|invalid|invalidate[ds]?|ineffective|bypass(?:ed|ing)?|cancel(?:led|s)? the (?:check|detection)|ignore[ds]?|defeat(?:ed)?|jumper(?:ed)?|short(?:ed)? (?:the|out)|override|force[ds]?|(?:switch|turn)(?:ed|ing|s)? off|deactivat(?:e|ed|es|ing))\b/i;

/**
 * Why a card may not be shown until a person releases it; empty when nothing blocks it. `unsure` is the page's codes
 * only one reader saw; `unsureSigns` the codes whose = or ≠ the two readers read differently.
 */
export function blockReasons(
  card: AlarmCard,
  page: { unsure: readonly string[]; unsureSigns?: readonly string[]; restricted: boolean },
): BlockReason[] {
  const reasons: BlockReason[] = [];
  if (page.restricted) reasons.push('restricted');
  const all = [
    card.meaning ?? '',
    ...card.conditions.map((c) => c.text),
    ...card.steps.map((s) => s.text),
  ];
  const codes = new Set([
    ...card.meaningSignals.map((s) => s.code),
    ...card.conditions.flatMap((c) => c.signals.map((s) => s.code)),
    ...card.steps.flatMap((s) => s.signals.map((x) => x.code)),
  ]);
  if (page.unsure.some((c) => c === card.code || codes.has(c))) reasons.push('codes_unsure');
  if ((page.unsureSigns ?? []).some((c) => codes.has(c))) reasons.push('sign_unsure');
  if (all.some((t) => GUARD.test(t) && SWITCH_OFF.test(t))) reasons.push('interlock');
  return reasons;
}
