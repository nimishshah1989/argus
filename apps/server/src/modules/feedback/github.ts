/**
 * The few GitHub REST calls a report needs (ADR 0285): is the repository private, commit a picture, open an issue.
 * Plain fetch with a timeout; every failure is an error whose message names the step and the status, never the key.
 */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export interface GitHub {
  /** The repository's privacy and default branch; throws when GitHub cannot say. */
  repository(): Promise<{ private: boolean; defaultBranch: string }>;
  /** Commits a file unless one is already at that path (a retried report), and returns the link that shows it. */
  putFile(path: string, bytes: Buffer, message: string, branch: string): Promise<string>;
  createIssue(issue: { title: string; body: string; labels: string[] }): Promise<{
    number: number;
    url: string;
  }>;
}

const API = 'https://api.github.com';
const TIMEOUT_MS = 20_000;

export class GitHubError extends Error {
  constructor(
    step: string,
    readonly status: number,
  ) {
    super(`GitHub ${step} failed (${status === 0 ? 'no answer' : `HTTP ${status}`})`);
  }
}

interface Repo {
  owner: string;
  name: string;
  token: string;
  fetch?: Fetch;
}

/** One call to GitHub with the key, a timeout and JSON headers; a network failure is a GitHubError. */
function caller(opts: Repo) {
  const doFetch: Fetch = opts.fetch ?? ((url, init) => fetch(url, init));
  return async (step: string, url: string, init: RequestInit = {}): Promise<Response> => {
    try {
      return await doFetch(url, {
        ...init,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${opts.token}`,
          'x-github-api-version': '2022-11-28',
          'user-agent': 'uptimo-reports',
          ...(init.body ? { 'content-type': 'application/json' } : {}),
        },
      });
    } catch {
      throw new GitHubError(step, 0);
    }
  };
}

async function json<T>(step: string, res: Response): Promise<T> {
  if (!res.ok) throw new GitHubError(step, res.status);
  return (await res.json()) as T;
}

export function createGitHub(opts: Repo): GitHub {
  const call = caller(opts);
  const base = `${API}/repos/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.name)}`;
  const blobUrl = (path: string, branch: string) =>
    `https://github.com/${opts.owner}/${opts.name}/blob/${encodeURIComponent(branch)}/${path}?raw=true`;
  const postIssue = (issue: object) =>
    call('issue', `${base}/issues`, { method: 'POST', body: JSON.stringify(issue) });

  return {
    async repository() {
      const body = await json<{ private?: unknown; default_branch?: unknown }>(
        'repository',
        await call('repository', base),
      );
      if (typeof body.private !== 'boolean' || typeof body.default_branch !== 'string')
        throw new GitHubError('repository', 200);
      return { private: body.private, defaultBranch: body.default_branch };
    },
    async putFile(path, bytes, message, branch) {
      const url = `${base}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
      const res = await call('picture', url, {
        method: 'PUT',
        body: JSON.stringify({ message, content: bytes.toString('base64'), branch }),
      });
      // 422: a file is already there (this report's picture, from a try whose issue failed); keep it.
      if (res.ok || res.status === 422) return blobUrl(path, branch);
      throw new GitHubError('picture', res.status);
    },
    async createIssue(issue) {
      let res = await postIssue(issue);
      // A label GitHub will not set must not hold the report back: file it without labels.
      if (res.status === 422 && issue.labels.length > 0)
        res = await postIssue({ ...issue, labels: [] });
      const body = await json<{ number?: unknown; html_url?: unknown }>('issue', res);
      if (typeof body.number !== 'number' || typeof body.html_url !== 'string')
        throw new GitHubError('issue', res.status);
      return { number: body.number, url: body.html_url };
    },
  };
}
