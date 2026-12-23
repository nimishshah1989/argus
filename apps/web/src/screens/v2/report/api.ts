import type { FeedbackCreate, FeedbackMineReply, FeedbackRow } from '@uptimo/shared';
import { http } from '../../../data/index.js';

export const mineKey = ['feedback', 'mine'] as const;

export const getMine = (): Promise<FeedbackMineReply> => http('/api/v1/feedback/mine');

export const sendReport = (body: FeedbackCreate): Promise<FeedbackRow> =>
  http('/api/v1/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
