/* eslint-disable i18next/no-literal-string -- icon names only; every visible word comes in as a prop or t() */
import { useTranslation } from 'react-i18next';
import { Icon } from './icons.js';

/** A row's open button (Nimish, 23 Dec: "the open button is not a proper open button"): a small secondary button
    with its word and an arrow, always shown, at the row's right edge, the same on every table. The accessible name
    keeps the row's name ("Open TC-12"); on a phone the word folds away and the arrow stays a bordered button. */
export function RowOpenButton({
  word,
  name,
  onOpen,
}: {
  /** The table's own word for opening; the kit's "Open" when it has none. */
  word: string | undefined;
  name: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const shown = word ?? t('v2m.open');
  return (
    <button
      type="button"
      className="v2-btn v2-btn-secondary v2-btn-small v2-row-open"
      aria-label={`${shown} ${name}`}
      onClick={(e) => (e.stopPropagation(), onOpen())}
    >
      <span className="v2-row-open-word" aria-hidden="true">
        {shown}
      </span>
      <Icon name="chevronRight" />
    </button>
  );
}
