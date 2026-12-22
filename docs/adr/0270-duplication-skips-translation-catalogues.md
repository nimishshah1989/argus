# ADR 0270: The copy detector skips the translation catalogues

- **Status:** accepted (22 Dec 2026, readiness scorecard, code quality step)

## Context

The nightly readiness run scores code quality green only with 0 serious SonarQube issues and duplication under 3%.
Main measured 3.0% (6,759 duplicated lines out of 227,569). A local SonarQube Community scan with the same settings as
`readiness.yml` reproduced the figure and listed the files behind it:

- 5,858 of the 6,759 lines (87%) are in the translation catalogues `packages/shared/src/i18n/*.en.ts` and
  `*.gu.ts` (58 files).
- SonarQube's copy detector compares token shapes, and it treats every string literal as the same token. A catalogue
  is a long list of `key: 'text',` lines, so two catalogues with keys in a similar order read as copies even though
  every key and every text differs. The files with the most flagged lines (`analytics.en.ts` 221, `review.en.ts`
  218, `plant.en.ts` 209) hold different words in the same shape.
- The catalogues cannot be shortened by sharing code: each key is a separate piece of text that a translator owns,
  and the English and Gujarati files must keep the same keys (catalogue tests).

The remaining ~900 lines were real copies in product code and tools, and are removed in the same change.

## Decision

1. `readiness.yml` passes `-Dsonar.cpd.exclusions='packages/shared/src/i18n/*.en.ts,packages/shared/src/i18n/*.gu.ts'`
   to the scanner. Only the copy detector skips these files.
2. Every other SonarQube rule still runs on the catalogues: they stay in `sonar.sources` and are not in
   `sonar.exclusions`. The assembling files (`en.ts`, `gu.ts`, `index.ts`, `overrides.ts`, `blank.ts`) are not
   excluded.
3. No other file or folder is excluded from duplication. The 3% target is unchanged.

## Consequences

- A real copy inside a catalogue (the same text under two keys) is no longer reported by SonarQube. The catalogue
  tests and translators' review remain the check for that.
- Duplication now measures code. A new copy anywhere else counts as before.
