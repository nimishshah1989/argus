/**
 * A count or an amount inside a sentence, grouped the way the tiles and tables print it (Indian grouping: 2,459;
 * 8,41,451.6). Only the look changes: the value is the engine's, rounded to `decimals` at most.
 */
export function grouped(value: number, decimals = 0): string {
  return value.toLocaleString('en-IN', { maximumFractionDigits: decimals });
}

/** The same, always with `decimals` places (1,169.0), for hours printed beside other one-place hours. */
export function groupedFixed(value: number, decimals: number): string {
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * An engine figure printed as a bare whole number of four or more digits ("2459") in the grouping its neighbours use
 * ("2,459"). Anything else (already grouped, decimals, units, words) comes back as it was.
 */
export function groupedText(printed: string): string {
  return /^\d{4,}$/.test(printed) ? grouped(Number(printed)) : printed;
}
