/**
 * Approved spoken text goes after what is already in the box: a technician often types the part number and says
 * the rest. Nothing typed is replaced, and the box's own limit still holds.
 */
export function addSpoken(current: string, spoken: string, max: number): string {
  const before = current.trim();
  const added = spoken.trim();
  if (added === '') return current;
  return (before === '' ? added : `${before} ${added}`).slice(0, max);
}
