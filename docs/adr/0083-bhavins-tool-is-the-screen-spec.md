# 0083 — Bhavin's tool is the spec for new screens; approvals are recorded on Nimish's behalf

Date: 14 Dec 2026 · Decided by Nimish at 17:19 UTC (22:49 IST) on a decision card in the thread "Elevate Argus beyond Bhavin's tool". This ADR records it; it does not widen it.

## Context

- The repo's rule is that no frontend code merges before Nimish approves the screen's wireframe (`CLAUDE.md` §3, `design/approved.json`, loop-guard). Approvals are his alone.
- On 14 Dec he asked for the whole plan to be built overnight by parallel threads, and said that Bhavin's tool is reference enough: take as much as possible from it, fit it into the Argus design language, and enhance what Bhavin did instead of changing it, because Bhavin has years on factory floors.
- The coordinator did not read that as lifting the approval gate and asked him. The card read: "Let new screens merge tonight without your wireframe sign-off?" He chose "Yes, Bhavin's tool is the spec", whose stated effect was: threads record wireframe approval on his behalf, citing this choice, and screens merge to staging overnight without him seeing them first. The other option was to build on branches and approve in one batch in the morning.

## Decision

1. For a **new screen that follows Bhavin's tool**, a build thread may record the wireframe approval on Nimish's behalf. The approval entry cites this ADR and his decision of 14 Dec 2026, 17:19 UTC.
2. Each such screen still gets a wireframe, and a spec note that names the page of Bhavin's tool it follows and what it adds. Where a brief departs from his tool, his structure wins unless the 14 Dec transcript shows he asked for the change.
3. The approval is recorded through the normal path (a `plan/` seed for protected files). If the approve command refuses to run for anyone but Nimish, the thread does not work around it: it keeps the screen PR green and ready, lists it in the handoff, and moves on.

## Limits

This decision does **not** cover, and these still need Nimish himself:

- changing the locked phone flows (floor, maintenance, TV board) beyond what Bhavin's own phone app does;
- turning General Work on (off by his decisions of 20 Nov and 13 Dec);
- loading real data anywhere, including staging;
- a screen that does not follow a page of Bhavin's tool;
- anything in production (there is no production environment today; "live" means staging).

No other guard is bypassed. Tests, loop-guard, the coverage table of a redesign ("a redesign never reduces scope"), tokens-only styling, the PII scan and "never edit or skip a test to get green" all stay as they are.

## Rejected

- Reading his words "you have more than enough reference" as approval. He was asked, and this ADR exists because he answered.
- A standing rule. This covers the 14 Dec build of the plan at https://claude.ai/artifact/Cr4es5WXMa4yXys9JHtsHF. A later batch of screens needs its own yes.

## Consequences

- Screens reach staging before Nimish has seen them. Staging has no real users and a screen PR can be reverted.
- Every approval recorded this way is findable: it cites ADR 0083. When he reviews, a screen he rejects is reverted or fixed in a new PR, and its approval entry is removed.
- He can end this at any time by saying so; threads then go back to waiting for his approval.
