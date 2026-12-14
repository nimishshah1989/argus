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

/** One long box of the report: the English in the box, and the words as spoken (empty when it was only typed). */
export interface SpokenBoxText {
  value: string;
  lang: string;
}

/** Typing keeps the spoken words unless the box is emptied; then they no longer belong to anything. */
export function afterTyping(lang: string, value: string): SpokenBoxText {
  return { value, lang: value.trim() === '' ? '' : lang };
}

/**
 * Approving the speak sheet adds the English to the box and the words as spoken beside it. English speech has no
 * second text (`original` is null): the box alone holds it.
 */
export function afterSpeaking(
  box: SpokenBoxText,
  spoken: { text: string; original: string | null },
  max: number,
): SpokenBoxText {
  return {
    value: addSpoken(box.value, spoken.text, max),
    lang: spoken.original === null ? box.lang : addSpoken(box.lang, spoken.original, max),
  };
}
