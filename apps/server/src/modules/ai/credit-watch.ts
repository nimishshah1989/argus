import { alarmLine } from '../../kernel/index.js';
import { AiProviderError, type AiProvider } from './provider.js';
import { NO_CREDIT } from './sarvam-chat.js';

/**
 * Sarvam's credit is paid in advance and has no balance endpoint (docs.sarvam.ai billing, 1 Jan 2027), so the first
 * refusal for lack of credit is the warning (ADR 0166): one `ai-credit` alarm line, which CloudWatch turns into the
 * alert e-mail (infra/terraform/alarms.tf), at most once an hour per process. The mechanic still gets the manual's
 * passages; only the written answer is missing until credit is added.
 */
const QUIET_MS = 60 * 60 * 1000;

export function watchCredit(
  provider: AiProvider,
  alarm: typeof alarmLine = alarmLine,
  now: () => number = Date.now,
): AiProvider {
  let last = -Infinity;
  return {
    modelRef: provider.modelRef,
    async complete(request) {
      try {
        return await provider.complete(request);
      } catch (error) {
        if (
          error instanceof AiProviderError &&
          error.message === `provider_rejected: ${NO_CREDIT}` &&
          now() - last >= QUIET_MS
        ) {
          last = now();
          alarm('ai-credit', {
            model: provider.modelRef,
            message: 'AI credit used up: manual answers stopped',
          });
        }
        throw error;
      }
    },
  };
}
