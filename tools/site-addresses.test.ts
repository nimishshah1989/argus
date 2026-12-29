import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

/**
 * A second company's address (infra/COMPANIES.md): Terraform keeps the address list in one parameter, every release's
 * refresh-env.sh copies it into .env, and `deploy.sh addresses` restarts only Caddy with it. The server's user data
 * never changes, so the server is never replaced to add a company.
 */
const root = new URL('..', import.meta.url).pathname;
const script = (name: string) => join(root, 'infra/instance', name);
const SECRET = JSON.stringify({
  DATABASE_URL: 'postgresql://fake-app:fake-pw-1@db.test/uptimo',
  MIGRATION_DATABASE_URL: 'postgresql://fake-master:fake-pw-2@db.test/uptimo',
  APP_API_PASSWORD: 'fake-pw-3',
});
const BASE_ENV =
  'ECR_REGISTRY=registry.test\nSITE_ADDRESS=cosmos.uptimo.example.com\nACME_EMAIL=ops@example.com\n' +
  'AWS_REGION=ap-south-1\nSECRET_ID=uptimo/staging\n';

let dir: string;
let bin: string;

function stub(name: string, body: string) {
  writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
}

/** `aws` answers the secret, and the parameter with PARAM (or fails when PARAM is unset, like a missing one). */
function stubAws(): void {
  stub(
    'aws',
    `echo "aws $*" >> "$UPTIMO_DIR/calls.log"
if [ "$1 $2" = "ssm get-parameter" ]; then
  [ -n "\${PARAM+x}" ] || { echo "ParameterNotFound" >&2; exit 254; }
  printf '%s\\n' "$PARAM"; exit 0
fi
if [ "$1" = "ecr" ]; then echo fake-password; exit 0; fi
echo '${SECRET}'`,
  );
}

const env = (extra: Record<string, string> = {}) => ({
  ...process.env,
  PATH: `${bin}:${process.env.PATH}`,
  UPTIMO_DIR: dir,
  HEALTH_TIMEOUT: '2',
  ...extra,
});
const refresh = (extra: Record<string, string> = {}) =>
  spawnSync('bash', [join(dir, 'instance/refresh-env.sh')], { encoding: 'utf8', env: env(extra) });
const siteLine = () =>
  readFileSync(join(dir, '.env'), 'utf8')
    .split('\n')
    .find((l) => l.startsWith('SITE_ADDRESS='));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'uptimo-sites-'));
  bin = join(dir, 'bin');
  mkdirSync(bin);
  mkdirSync(join(dir, 'instance'));
  copyFileSync(script('refresh-env.sh'), join(dir, 'instance/refresh-env.sh'));
  copyFileSync(script('deploy.sh'), join(dir, 'instance/deploy.sh'));
  chmodSync(join(dir, 'instance/refresh-env.sh'), 0o755);
  writeFileSync(join(dir, '.env'), BASE_ENV);
  writeFileSync(join(dir, 'docker-compose.yml'), '');
  stubAws();
  stub(
    'docker',
    `echo "SITE_ADDRESS=\${SITE_ADDRESS:-} IMAGE_TAG=\${IMAGE_TAG:-} docker $*" >> "$UPTIMO_DIR/calls.log"
if [ "$1" = "login" ]; then cat > /dev/null; fi
exit 0`,
  );
});

describe('company addresses on the shared server', () => {
  it('copies the address list from the parameter into .env, leaving every other line', () => {
    const res = refresh({ PARAM: 'cosmos.uptimo.example.com, resource.uptimo.example.com' });
    expect(res.status, res.stderr).toBe(0);
    expect(siteLine()).toBe(
      'SITE_ADDRESS="cosmos.uptimo.example.com, resource.uptimo.example.com"',
    );
    // Every other line stays; the address the server was built with is kept once, as the one that must stay first.
    const rest = readFileSync(join(dir, '.env'), 'utf8')
      .split('\n')
      .filter((l) => !l.startsWith('SITE_'));
    expect(rest.join('\n')).toBe(
      BASE_ENV.split('\n')
        .filter((l) => !l.startsWith('SITE_'))
        .join('\n') + 'BASE_SITE_ADDRESS="cosmos.uptimo.example.com"\n',
    );
    expect(readFileSync(join(dir, 'calls.log'), 'utf8')).toContain(
      'ssm get-parameter --name /uptimo/site-address',
    );
  });

  it('keeps .env as it is when there is no parameter, so a server older than it still starts', () => {
    const res = refresh();
    expect(res.status, res.stderr).toBe(0);
    expect(siteLine()).toBe('SITE_ADDRESS=cosmos.uptimo.example.com');
  });

  it('refuses a value that is not host names, so the parameter cannot add a line to .env', () => {
    for (const bad of ['a.example.com"\nEVIL=1', 'a.example.com; rm -rf /', '$(id)', 'None']) {
      writeFileSync(join(dir, '.env'), BASE_ENV);
      const res = refresh({ PARAM: bad });
      expect(res.status).toBe(0);
      expect(readFileSync(join(dir, '.env'), 'utf8')).toBe(BASE_ENV);
    }
  });

  it("ignores a list that does not start with the main company's address, so Cosmos cannot lose its own", () => {
    for (const bad of [
      'cosmos.staging.uptimo.example.com, resource.uptimo.example.com',
      'resource.uptimo.example.com, cosmos.uptimo.example.com',
    ]) {
      const res = refresh({ PARAM: bad });
      expect(res.status).toBe(0);
      expect(res.stdout).toContain('must start with cosmos.uptimo.example.com');
      expect(siteLine()).toBe('SITE_ADDRESS=cosmos.uptimo.example.com');
    }
    // A company taken off the list again: back to the main address alone.
    refresh({ PARAM: 'cosmos.uptimo.example.com, resource.uptimo.example.com' });
    refresh({ PARAM: 'cosmos.uptimo.example.com' });
    expect(siteLine()).toBe('SITE_ADDRESS="cosmos.uptimo.example.com"');
  });

  it('restarts only Caddy, on the running release, with the new list', () => {
    writeFileSync(join(dir, '.current_tag'), 'abc123\n');
    const res = spawnSync('bash', [join(dir, 'instance/deploy.sh'), 'addresses'], {
      encoding: 'utf8',
      env: env({ PARAM: 'cosmos.uptimo.example.com, resource.uptimo.example.com' }),
    });
    expect(res.status, res.stdout + res.stderr).toBe(0);
    const ups = readFileSync(join(dir, 'calls.log'), 'utf8')
      .split('\n')
      .filter((l) => l.includes('compose up'));
    expect(ups).toEqual([
      'SITE_ADDRESS=cosmos.uptimo.example.com, resource.uptimo.example.com IMAGE_TAG=abc123 docker compose up -d caddy',
    ]);
  });

  it('starts nothing when no release is running yet', () => {
    const res = spawnSync('bash', [join(dir, 'instance/deploy.sh'), 'addresses'], {
      encoding: 'utf8',
      env: env({ PARAM: 'cosmos.uptimo.example.com' }),
    });
    // Nothing running yet: it says so and starts nothing.
    expect(res.status).toBe(1);
    expect(res.stdout).toContain('deploy first');
    expect(readFileSync(join(dir, 'calls.log'), 'utf8')).not.toContain('compose up');
  });
});
