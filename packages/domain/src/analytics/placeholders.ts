/**
 * ADR 0076: the server's redactor writes `[P1]`, `[PLANT]` and `[PHONE]` where a name or number was. They are not
 * words about the fault, so the classifiers drop them: a suggestion never depends on who was named in the text.
 */
export const withoutPlaceholders = (text: string): string =>
  text.replace(/\[(?:P\d+|PLANT|PHONE)\]/g, ' ');
