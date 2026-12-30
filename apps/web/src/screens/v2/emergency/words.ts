import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  EMERGENCY_WORDS,
  emergencyShowsGujarati,
  emergencyWordKey,
  type EmergencyWord,
} from '@uptimo/shared';
import { getConfig } from '../../../api.js';
import { getToken } from '../../../data/index.js';

/**
 * The floor words of the emergency screens in this company's lines: English and Hindi, plus Gujarati unless the
 * company has it switched off (emergency-line.ts). Until the company is known, all three show.
 */
export function useFloorWords(): Record<EmergencyWord, string> {
  const { t } = useTranslation();
  const config = useQuery({
    queryKey: ['config'],
    queryFn: getConfig,
    enabled: getToken() !== null,
    staleTime: 5 * 60_000,
  });
  const gujarati = emergencyShowsGujarati(config.data?.features);
  return Object.fromEntries(
    EMERGENCY_WORDS.map((word) => [word, t(emergencyWordKey(word, gujarati))]),
  ) as Record<EmergencyWord, string>;
}
