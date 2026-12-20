import { useTranslation } from 'react-i18next';
import { DOC_REF } from '@uptimo/shared/doc-ref';
import { DocHead, useDocHead } from '../doc-head/DocHead.js';

const REGISTER = 'breakdowns';

/**
 * The Breakdown log as a controlled document (Bhaven's review row 51, ADR 0217): the plant's number and title for it,
 * shown and edited at the top as the Machines register's are (row 24). Its Excel carries both: the number in row 1,
 * the title as the sheet's name (the old export's "Breakdown History" sheet). Until the plant sets them: CE-MTN-F-04,
 * "Breakdown History".
 */
export function useLogDoc(): { bar: React.ReactNode; formNo: string; title: string } {
  const { t } = useTranslation();
  const fallback = { formNo: DOC_REF.breakdowns, title: t('bdReview.doc.title') };
  const head = useDocHead(REGISTER, fallback);
  return {
    bar: <DocHead register={REGISTER} fallback={fallback} />,
    formNo: head.formNo,
    title: head.title,
  };
}
