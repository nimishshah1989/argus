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
   monthly spending cap and, in production, the filed residency record still apply.
3. **A company admin can switch it off:** Settings > Company, "Read plate photos with AI" (`features.plateReading`).
   It is on unless set to false. Off hides "Add from photos" and refuses both readings with a plain message.
4. **The photo step says so in one line:** "The plate photo is read by AI in India. You check every value."
