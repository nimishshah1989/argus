import { useTranslation } from 'react-i18next';
import type { SetupTemplateStep } from '@uptimo/shared/setup';
import { TemplateActions, TemplateLook } from './Upload.js';

/**
 * The upload of one list as it opens, without its own button: the template, its columns with two sample rows, and the
 * chosen file's preview. A page holding two lists' files behind one button (People and Logins) draws one per list.
 */
export function UploadBody({ step }: { step: SetupTemplateStep }) {
  const { t } = useTranslation();
  return (
    <TemplateActions step={step} name={t(`setup.step.${step}`)} documents={false}>
      <TemplateLook step={step} />
    </TemplateActions>
  );
}
