import { useTranslation } from 'react-i18next';
import type { MessageKey } from '@uptimo/shared/i18n';
import type { Words } from './model.js';

/** The screen's `t`, taking the keys the model builds from parts (`spares.tile.${id}`). */
export function useWords(): Words {
  const { t } = useTranslation();
  return (key, values) => t(key as MessageKey, { ...(values ?? {}) }) as string;
}
