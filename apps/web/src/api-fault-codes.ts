import { useQuery } from '@tanstack/react-query';
import {
  faultLearningReplySchema,
  plantRulesReplySchema,
  ruleDecisionSchema,
  type FaultLearning,
  type PlantRulesReply,
  type RuleDecisionBody,
  type RuleDecisionRow,
} from '@uptimo/shared';
import { defineResource } from './data/index.js';

/** The part and fault reader's plant words and learning (ADR 0331); kept out of `api.ts`, which is over its size. */

const rules = defineResource<unknown>({
  key: 'fault-code-rules',
  path: '/api/v1/fault-codes/rules',
});
const learning = defineResource<unknown>({
  key: 'fault-code-learning',
  path: '/api/v1/fault-codes/learning',
});

/** `GET /fault-codes/rules`: the words this plant approved, for the close form to suggest with. */
export const usePlantRules = () =>
  useQuery({
    queryKey: ['fault-code-rules', 'one', null],
    queryFn: async (): Promise<PlantRulesReply> => plantRulesReplySchema.parse(await rules.one()),
    staleTime: 5 * 60_000,
  });

export const faultLearningQuery = {
  queryKey: ['fault-code-learning', 'one', null],
  queryFn: async (): Promise<FaultLearning> => faultLearningReplySchema.parse(await learning.one()),
} as const;
/** `GET /fault-codes/learning`: drafts with their test, decisions and accuracy per field and month. */
export const useFaultLearning = () => useQuery(faultLearningQuery);

/** `POST /fault-codes/rules`: approve or reject one draft; the stored decision answers. */
export const decideRule = async (body: RuleDecisionBody): Promise<RuleDecisionRow> =>
  ruleDecisionSchema.parse(
    await rules.create(body, {
      idempotencyKey: `rule-${body.decision}-${body.kind}-${body.word}-${body.code}`,
    }),
  );
