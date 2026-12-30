import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DocHead as Head } from '@uptimo/shared';
import { PageActions } from '../../../ui/v2/button.js';
import './doc-head.css';

/** The bar itself, with no reads: the number and title, then the page's actions. */
export function DocHeadBar({
  head,
  edit,
  children,
}: {
  head: Required<Head>;
  /** A quiet edit beside the number it changes (Nimish, 23 Dec: not a big button alone at the far right). */
  edit?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <PageActions
      context={
        <div className="v2-doc-head">
          {/* A company that has typed no number shows none; the edit then sits beside the title, never alone on a
              line of its own under it, so whoever may add a number still finds it. */}
          {head.formNo ? (
            <>
              <strong className="v2-doc-head-title">{head.title}</strong>
              <span className="v2-doc-head-no">
                {t('review.doc.number')} <strong>{head.formNo}</strong>
                {edit}
              </span>
            </>
          ) : (
            <span className="v2-doc-head-no">
              <strong className="v2-doc-head-title">{head.title}</strong>
              {edit}
            </span>
          )}
        </div>
      }
    >
      {children}
    </PageActions>
  );
}
