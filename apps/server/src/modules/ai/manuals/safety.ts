/**
 * Which passages are withheld (ADR 0166). A manual also tells how to switch off its own guards: keep-relay or
 * parameter settings that make a door, guard, interlock or overtravel check "invalid". Those passages are kept (they
 * are part of the manual and an admin can see them) but never shown to a question or sent to the AI. The rule errs on
 * the side of withholding; an admin can release a passage by hand.
 */

const GUARD =
  /\b(interlock|inter-lock|door|guard|safety|light curtain|overtravel|over travel|over-travel|limit switch|emergency stop|e-stop)\b/i;
const SWITCH_OFF =
  /\b(disable[ds]?|disabling|invalid|invalidate[ds]?|ineffective|bypass(?:ed|ing)?|cancel(?:led|s)? the (?:check|detection)|ignore[ds]?|defeat(?:ed)?|jumper(?:ed)?|short(?:ed)? (?:the|out)|override|(?:switch|turn)(?:ed|ing|s)? off|deactivat(?:e|ed|es|ing))\b/i;

/** A row of a keep-relay or PMC bit table: "| K0 | 0 | 0 : No door interlock function. 1 : ... |". */
const SETTING_ROW = /^\s*\|\s*K\s*[O0-9]{1,3}\s*\|\s*[0-7]\s*\|/gim;
// The two meanings may sit on separate lines of the row.
const BIT_MEANING = /\b0\s*[:：]\s*[\s\S]{3,}?\b1\s*[:：]/;

// A keep-relay bit set to bypass a check ("K3.1=1 Pallet clamp bypass on"), or a row the maker keeps for itself
// ("Reserved for manufacturer", 此位元為機械製造廠專用): settings for the maker's engineer, never a floor fix.
const KEEP_BIT = /\bK\s*\d{1,3}\s*\.\s*[0-7]\s*=\s*1/i;
const BYPASS = /\bbypass(?:ed|es|ing)?\b/i;
const MAKER_ONLY = /\breserved for (?:the )?manufacturer\b|機械製造廠專用|机械制造厂专用/i;

/**
 * True when a passage tells how to switch off a guard or interlock, or is part of the machine's keep-relay settings
 * (the bits that switch whole functions, door interlock included, on or off: work for the maker's engineer, never a
 * floor fix).
 */
export function isRestricted(text: string): boolean {
  const settingRows = text.match(SETTING_ROW)?.length ?? 0;
  if (settingRows >= 1 && BIT_MEANING.test(text)) return true;
  if (/\bkeep relay\b/i.test(text) && BIT_MEANING.test(text)) return true;
  if (MAKER_ONLY.test(text) || (BYPASS.test(text) && KEEP_BIT.test(text))) return true;
  // A guard named with a word that switches it off is withheld whatever else the text says ("bypass the door
  // interlock with a jumper"): the rule errs on the side of withholding.
  return GUARD.test(text) && SWITCH_OFF.test(text);
}
