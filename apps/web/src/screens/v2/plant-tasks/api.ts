import type {
  AnswerChecklistBody,
  CreatePlantTaskBody,
  PlantTasksReply,
  TaskDetail,
} from '@uptimo/shared';
import { http, idempotencyKey } from '../../../data/index.js';

/** The plant task routes (ADR 0450). */
const BASE = '/api/v1/plant-tasks';
export const TASKS_KEY = ['plant-tasks'] as const;

export const listTasks = (from: string, to: string): Promise<PlantTasksReply> =>
  http(`${BASE}?from=${from}&to=${to}`);

const json = (method: string, body: unknown, key?: string): RequestInit => ({
  method,
  headers: {
    'content-type': 'application/json',
    ...(key ? { 'idempotency-key': key } : {}),
  },
  body: JSON.stringify(body),
});

/** `key`: the form's own, kept while the body is unchanged, so a retry after a dropped reply makes no second task. */
export const createTask = (
  body: CreatePlantTaskBody,
  key: string = idempotencyKey(),
): Promise<{ seriesId: string | null; ticketId: string | null; ref: string | null }> =>
  http(BASE, json('POST', body, key));

export const answerChecks = (ticketId: string, body: AnswerChecklistBody): Promise<TaskDetail> =>
  http(`${BASE}/${ticketId}/checklist`, json('PUT', body));
