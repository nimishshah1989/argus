/**
 * Alarm rows of one maker often differ only by the axis they name ("X AXIS SERVO ALARM", "Y AXIS SERVO ALARM"), so
 * word and meaning search rank them alike. When a question names one axis, rows that name only other axes go last
 * (ADR 0474). Rows are never dropped: a wrong-axis row can still be the nearest help.
 */

/** One or more axis letters before the word axis: "X AXIS", "X-axis", "XAXIS", "X/Y/Z AXIS", "X, Y AXES". */
const AXES_BEFORE =
  /(?<![A-Z0-9])([XYZABCUVW](?:\s*[,/&]\s*[XYZABCUVW]|\s+AND\s+[XYZABCUVW])*)\s*-?\s*AX(?:IS|ES)\b/g;
/** The letter after the word axis: "axis X", "axis-Y", and the second letter of "X axis and Y". */
const AXIS_AFTER = /\bAX(?:IS|ES)\s*-?\s*(?:(?:AND|[,/&])\s*)?([XYZABCUVW])(?![A-Z0-9])/g;
/** Hindi and Gujarati words for axis after the letter, as a mechanic may type them. */
const AXIS_LOCAL =
  /(?<![A-Z0-9])([XYZABCUVW])\s*-?\s*(?:अक्ष|ऐक्सिस|एक्सिस|ધરી|એક્સિસ)(?![\p{L}\p{M}])/gu;

/** The axis letters a text names, upper case, in order, each once. */
export function axesIn(text: string): string[] {
  const upper = text.toUpperCase();
  const found: string[] = [];
  const add = (letters: string) => {
    for (const l of letters.replace(/AND/g, ' ').match(/[XYZABCUVW]/g) ?? [])
      if (!found.includes(l)) found.push(l);
  };
  for (const m of upper.matchAll(AXES_BEFORE)) add(m[1]!);
  for (const m of upper.matchAll(AXIS_AFTER)) add(m[1]!);
  for (const m of upper.matchAll(AXIS_LOCAL)) add(m[1]!);
  return found;
}

/** The one axis a question asks about, or null when it names none or several. */
export function axisAsked(question: string): string | null {
  const axes = axesIn(question);
  return axes.length === 1 ? axes[0]! : null;
}

/**
 * Hits in the same order, except that when the question names one axis, hits naming only other axes move to the end.
 * Hits found by a code the question named stay where they are.
 */
export function rankByAxis<
  T extends { body: string; section?: string | null; by: readonly string[] },
>(hits: readonly T[], question: string): T[] {
  const axis = axisAsked(question);
  if (axis === null) return [...hits];
  const otherAxisOnly = (h: T) => {
    if (h.by.includes('code')) return false;
    const axes = axesIn(`${h.section ?? ''}\n${h.body}`);
    return axes.length > 0 && !axes.includes(axis);
  };
  return [...hits.filter((h) => !otherAxisOnly(h)), ...hits.filter(otherAxisOnly)];
}
