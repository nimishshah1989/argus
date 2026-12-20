import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DocHead as Head } from '@uptimo/shared';
import { PageActions } from '../../../ui/v2/button.js';
import './doc-head.css';

/** The bar itself, with no reads: the number and title, then the page's actions. */
export function DocHeadBar({ head, children }: { head: Required<Head>; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <PageActions
      context={
        <div className="v2-doc-head">
          <strong className="v2-doc-head-title">{head.title}</strong>
          <span className="v2-doc-head-no">
            {t('review.doc.number')} <strong>{head.formNo}</strong>
          </span>
        </div>
      }
    >
      {children}
    </PageActions>
  );
}
