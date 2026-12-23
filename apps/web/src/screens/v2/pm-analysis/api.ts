import type { PmAnalysisMonths, PmAnalysisReply } from '@uptimo/shared/pm-analysis';
import { http } from '../../../data/index.js';

/** PM analytics (ADR 0315): how the PMs of the last 1, 3 or 12 months went. */
export const PM_ANALYSIS_PATH = '/analytics/pm-analytics';

export const pmAnalysisKey = (months: PmAnalysisMonths) => ['pm-analysis', months] as const;

export const getPmAnalysis = (months: PmAnalysisMonths): Promise<PmAnalysisReply> =>
  http(`/api/v1/pm/analysis?months=${months}`);
