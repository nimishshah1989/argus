# 0382 — Plate reading and the model lookup need no signed company consent

Date: 30 Dec 2026 · Thread "Add machines from photos". Partly supersedes ADR 0380 (consent for the plate photo) and
ADR 0381 (its plate-only letter). Nimish (30 Dec 04:05Z, project chat): "the model number and the information
available about the model is a publicly available data ... Why does the AI need to store that this company has this
particular machine? It's just sending information for that particular machine or that image to the system and
fetching data. I don't believe there is any privacy issue required also." Earlier (04:03Z): live "across the board,
demos and all", on Amazon Bedrock with one good model.

## Decision

1. **`machine_plate` and `model_lookup` are consent-free features** (`CONSENT_FREE` in `ai/gates.ts`). They run
   without an `ai.consent` row on every company. Every other AI feature (diagnosis, setup reading, the manuals) keeps
   its consent rule unchanged, and `ai:consent` still records those. Nothing records or shows that a company signed for
   plate reading.
2. **The limits that make this reasonable stay in code:** only the photo taken as the details plate is sent, only to
   Claude on Amazon Bedrock through an India profile (`in.`, Mumbai and Hyderabad); the machine photo and the company
   name are never sent; the lookup sends the make and model words only; nothing is saved until a person ticks it; the
   monthly spending cap still applies.
3. **This ADR is the residency record for these two features only.** In production, `AI_RESIDENCY_RECORD` stays
   unset: plate reading (Claude Sonnet 5 on Amazon Bedrock, profile `in.anthropic.claude-sonnet-5`, inference only in
   Mumbai and Hyderabad) and the lookup (Anthropic's API with web search, outside India, make and model words only)
   run on Nimish's decision above. Diagnosis, setup reading and the manuals still need the filed record and consent.
4. **A company admin can switch it off:** Settings > Company, "Read plate photos with AI" (`features.plateReading`).
   It is on unless set to false. Off hides "Add from photos" and refuses both readings with a plain message.
5. **The photo step says so in one line:** "The plate photo is read by AI in India. You check every value."

## What the providers state (checked 30 Dec 2026)

- Amazon Bedrock never shares content with the model provider (Anthropic) in any mode; by default AWS may keep inputs
  and outputs for abuse detection (no period stated for that mode); in its review mode up to 30 days inside AWS.
  [Bedrock data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html). "Model
  providers don't have access to ... customer prompts and completions."
  [Bedrock data protection](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html). Neither page
  says anything about training.
- India profile: "Requests route only between ap-south-1 and ap-south-2."
  [AWS, 29 Sep 2026](https://aws.amazon.com/blogs/machine-learning/amazon-bedrock-expands-claude-model-availability-to-india-cross-region-inference/)
- Anthropic API: "Conversation content (your prompts and Claude's outputs) is not retained by default"; "Retained data
  is never used for model training without your express permission"; flagged content may be kept up to 2 years. No
  retention period is stated for web search queries, and web search is not eligible for zero data retention.
  [API and data retention](https://platform.claude.com/docs/en/build-with-claude/api-and-data-retention)
