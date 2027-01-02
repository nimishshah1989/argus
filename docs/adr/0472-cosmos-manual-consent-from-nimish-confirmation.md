# 0472 — Cosmos's manual-answer consent is recorded from Nimish's confirmation until its signed letter arrives

Date: 2 Jan 2027 · Thread "Build Ask the manual". ADR 0381 records a consent with its signed letter. For Cosmos's
manual answers (`manual_answer`, `manual_hint`) Nimish confirmed in writing that Cosmos has consented ("We have the
consent, you go ahead", 1 Jan 18:34Z; "that cosmos consent is on, you go ahead and get it started", 2 Jan 02:08Z)
and asked for written answers to go live without waiting for the letter. We have not seen the signed letter.

## Decision

1. `pnpm ai:consent cosmos` is run with, as its `--letter`, a one-page record that says exactly that: Nimish's
   confirmation on 2 Jan 2027, the features (manual answers only), Sarvam in India, names removed, bypass pages never
   sent, the US$10 monthly limit, and that the signed letter has not been seen. `--features manual_answer,manual_hint` (left out, the
   tool would open every feature), `--signed-on 2027-01-02` is the day of the confirmation: the stored `signedOn` field
   then holds the date of the document kept as the letter, and that document says it is a confirmation, not a
   signature, `--wording nimish-confirm-2027-01-02`, and `--by` is the Cosmos admin
   login that records it. No signer or signing date is invented.
2. When the signed letter arrives it is recorded the same way, replacing this record.
3. This covers only Cosmos's manual features. Every other company and feature still needs its signed letter (ADR
   0381).

## Why

The tool's fields all hold true facts this way, and the stored record says plainly what it is, so anyone who reads
the company's files later sees that the letter is still owed.
