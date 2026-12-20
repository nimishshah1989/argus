import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useKeptState } from './kept-place.js';

/**
 * What a section keeps below the fold (ADR 0036 R1): a native, closed
 * `<details class="v2-show-detail"><summary>{label ?? t('insight.detail.show')}</summary>{children}</details>`.
 * Opened, it stays open when Back returns to the page (Bhaven's review row 40).
 */
export function ShowDetail({
  children,
  label,
}: {
  children: ReactNode;
  label?: string;
}): ReactElement {
  const { t } = useTranslation();
  // Named by its own label; the default one is shared by many sections, so it keeps nothing.
  const [open, setOpen] = useKeptState(false, label ? `detail:${label}` : null);
  return (
    <details className="v2-show-detail" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{label ?? t('insight.detail.show')}</summary>
      {children}
    </details>
  );
}
