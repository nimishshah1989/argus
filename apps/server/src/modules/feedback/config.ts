/**
 * Where reports go (ADR 0285): one GitHub repository and a key for it, both server settings. Without both, reports
 * wait in the database. Messages name a variable, never a value.
 */
export interface FeedbackConfig {
  /** `owner/name`, or null when not set. */
  repo: { owner: string; name: string } | null;
  token: string | null;
  /** The branch pictures are committed to; the repository's default branch when null. */
  branch: string | null;
  /** Which install this is (APP_ENV): put on the issue so Cosmos and the demo are told apart. */
  environment: string;
}

type Env = Record<string, string | undefined>;
const present = (value: string | undefined): string | null =>
  value !== undefined && value.trim() !== '' ? value.trim() : null;

const REPO = /^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/;
const BRANCH = /^[A-Za-z0-9._/-]{1,100}$/;

export function feedbackConfigFromEnv(env: Env): FeedbackConfig {
  const repoText = present(env.GITHUB_REPORTS_REPO);
  const match = repoText ? REPO.exec(repoText) : null;
  if (repoText && !match)
    throw new Error('Feedback config: GITHUB_REPORTS_REPO must look like owner/name');
  const branch = present(env.GITHUB_REPORTS_BRANCH);
  if (branch && !BRANCH.test(branch))
    throw new Error('Feedback config: GITHUB_REPORTS_BRANCH is not a branch name');
  return {
    repo: match ? { owner: match[1]!, name: match[2]! } : null,
    token: present(env.GITHUB_REPORTS_TOKEN),
    branch,
    environment: present(env.APP_ENV) ?? 'development',
  };
}

export const isConfigured = (config: FeedbackConfig): boolean =>
  config.repo !== null && config.token !== null;
