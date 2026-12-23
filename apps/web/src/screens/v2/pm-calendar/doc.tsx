import { useTranslation } from 'react-i18next';
import { DOC_REF } from '@uptimo/shared/doc-ref';
import { DocHead, useDocHead } from '../doc-head/DocHead.js';

const REGISTER = 'pm';

/**
 * The PM plan as a controlled document (Bhaven's review PM1): the plant's ISO number and title at the top of the PM
 * pages, set in place by the plant head or admin (the same component as the Machines register, row 24, and the
 * Breakdown log, row 51). The Excel carries the number. Until the plant sets them: CE-MTN-F-02, "Preventive
 * maintenance plan".
 */
export function usePmDoc(): { bar: React.ReactNode; formNo: string; title: string } {
  const { t } = useTranslation();
  const fallback = { formNo: DOC_REF.pm, title: t('pm.doc.title') };
  const head = useDocHead(REGISTER, fallback);
  return {
    bar: <DocHead register={REGISTER} fallback={fallback} />,
    formNo: head.formNo,
    title: head.title,
  };
}
