# ADR 0245: Closing the first security scan's findings

- **Status:** accepted (Nimish asked on 21 Dec 2026 for every readiness-scorecard step to be worked; scorecard
  steps 17, 19 and 20)

## Context

The first readiness scorecard (21 Dec) ran CodeQL, Semgrep, SonarQube, ZAP and lychee over Argus. Most findings were
in tests, tools and the research HTML under `docs/discovery`, but a handful were real:

- CI pasted the pull request's branch name (`github.head_ref`) straight into a shell line in `loop.yml`. A branch name
  is text anyone opening a pull request chooses, so a name like `x";curl …|sh;"` would run in CI.
- The content security policy lives in a meta tag, which cannot carry `frame-ancestors`; ZAP reports the policy as
  having a directive with no fallback.
- The service worker obeyed a `SKIP_WAITING` message without checking who sent it.
- About a dozen promises in the web app were started and never awaited or marked as deliberately ignored.
- `/desk/WR-1` (a ticket reference typed into the address) failed instead of opening the ticket.
- Six outside links in the research notes were dead.

## Decision

1. **Workflow scripts read refs from the environment.** `run:` lines use `$GITHUB_HEAD_REF`, `$GITHUB_BASE_REF` and
   `$GITHUB_EVENT_NAME`, never `${{ github.head_ref }}` and the like. Text a person can choose (PR body, title, branch
   name) reaches a script only through `env:`.
2. **Caddy sends the content security policy as a header too**: the meta policy plus `frame-ancestors 'none'`.
   `tools/csp-header.test.ts` keeps the two the same. The meta tag stays so a dev server or plain file server still
   gets the policy.
3. **`style-src 'unsafe-inline'` stays.** Scripts are already `'self'` only, with nothing inline. The bottom sheet's
   scroll lock (radix Dialog) writes a `<style>` element at run time whose content changes, so neither a hash nor a
   per-reply nonce (the app is static files) can replace it. Injected CSS cannot run script; the risk is accepted
   and recorded with the scorecard's triaged findings (`tools/readiness/accepted.json`, ADR 0240).
4. **The service worker acts only on messages from this site's own pages.**
5. **A typed ticket reference opens its ticket.** `/desk/<ref>` looks the reference up with the header search and
   moves to `/desk/<id>`; a reference that matches nothing says so.
6. **Every un-awaited promise is either awaited or marked `void`.** The twelve SonarQube found were all `navigate()`
   calls (react-router 7 returns a promise from it); a whole-repo run of `@typescript-eslint/no-floating-promises`
   found no others.

## Consequences

- A workflow change that pastes `${{ github.head_ref }}` or a PR text into `run:` is a review failure.
- If the scroll lock is ever replaced with one that needs no `<style>` element, `style-src` drops `'unsafe-inline'`.
- Changing the meta policy without the Caddyfile (or the other way round) fails `tools/csp-header.test.ts`.
