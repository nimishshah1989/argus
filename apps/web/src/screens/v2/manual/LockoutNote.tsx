import { useTranslation } from 'react-i18next';
import type { IconName } from '../../../ui/v2/icons.js';
import { Notice } from '../../../ui/v2/notice.js';

const ICON: IconName = 'alert';

/**
 * The Likely causes card's "Lockout first" notice in short form, beside every set of steps the manuals give: the
 * manual's steps send a mechanic into panels and circuits, so the plant's lockout comes first.
 */
export function LockoutNote() {
  const { t } = useTranslation();
  return (
    <Notice tone="neutral" icon={ICON} title={t('diagnosis.lockoutTitle')}>
      {t('manual.lockout')}
    </Notice>
  );
}
