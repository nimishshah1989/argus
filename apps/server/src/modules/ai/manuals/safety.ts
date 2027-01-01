/**
 * Which passages are withheld (ADR 0166). A manual also tells how to switch off its own guards: keep-relay or
 * parameter settings that make a door, guard, interlock or overtravel check "invalid". Those passages are kept (they
 * are part of the manual and an admin can see them) but never shown to a question or sent to the AI. The rule errs on
 * the side of withholding; an admin can release a passage by hand.
 */

const GUARD =
  /\b(interlock|inter-lock|door|guard|safety|light curtain|overtravel|over travel|over-travel|limit switch|emergency stop|e-stop)\b/i;
const SWITCH_OFF =
  /\b(disable[ds]?|disabling|invalid|invalidate[ds]?|ineffective|bypass(?:ed|ing)?|cancel(?:led|s)? the (?:check|detection)|ignore[ds]?|defeat(?:ed)?|jumper(?:ed)?|short(?:ed)? (?:the|out)|override)\b/i;
const SETTING = /\b(keep relay|k\d{1,3}(?:\.\d)?|parameter|bit ?\d|=\s*1|=\s*0|setting)\b/i;

/** A row of a keep-relay or PMC bit table: "| K0 | 0 | 0 : No door interlock function. 1 : ... |". */
const SETTING_ROW = /^\s*\|\s*K\s*[O0-9]{1,3}\s*\|\s*[0-7]\s*\|/gim;
const BIT_MEANING = /\b0\s*[:：]\s*.{3,}\b1\s*[:：]/;

/**
 * True when a passage tells how to switch off a guard or interlock, or is part of the machine's keep-relay settings
 * (the bits that switch whole functions, door interlock included, on or off: work for the maker's engineer, never a
 * floor fix).
 */
export function isRestricted(text: string): boolean {
  const settingRows = text.match(SETTING_ROW)?.length ?? 0;
  if (settingRows >= 1 && BIT_MEANING.test(text)) return true;
  if (/\bkeep relay\b/i.test(text) && BIT_MEANING.test(text)) return true;
  if (!GUARD.test(text) || !SWITCH_OFF.test(text)) return false;
  return SETTING.test(text) || /\b(how to|procedure|steps?)\b/i.test(text);
}
