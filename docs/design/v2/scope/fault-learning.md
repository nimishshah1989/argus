# Coverage: Part and fault learning (`screens/v2/fault-learning`, Settings > Lists and words)

New page, 24 Dec 2026 (ADR 0331; Nimish: "ensure that the colour coding and learning loop as you described is built
and tested"). No v1 page to replace, so nothing is taken away. Shown to Nimish as screenshots before it goes live.

| Item                                                                                                     | Source                                 | v2  | Where in v2         |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------- | --- | ------------------- |
| How many close-outs people checked                                                                       | `GET /fault-codes/learning` `checks`   | new | under the heading   |
| Words to approve: "word" means code (field), corrections, people, share that agree                       | `drafts`                               | new | one card per draft  |
| Each draft's test on checked breakdowns: tried on, fixes, breaks (green when it breaks none)             | `drafts[].replay`                      | new | pill on the card    |
| Approve and Reject for a named person who may change the lists; others see why they cannot               | `canDecide`, `POST /fault-codes/rules` | new | buttons on the card |
| Decided: approved or rejected, the word and code, who and when                                           | `decisions`                            | new | list under drafts   |
| Right first time by month and field: kept, changed, filled a blank, right first time; newest month above | `accuracy`                             | new | kit table           |

## Design sweep, 29 Dec 2026

Polish only (Nimish, 29 Dec 23:27 IST: "fix this cosmetic stuff", nothing moves): headings, card widths, alignment, spacing and date wording. Nothing on this screen was moved, renamed, added or removed.

Round 2 of the design sweep (29 Dec): phone layout, padding, label alignment and state labels only. Nothing moved, renamed, added or removed.

Round 3 of the design sweep (29 Dec 2026, polish only, nothing moved or removed from the page): see docs/loop/handoff/settings-polish.md.
