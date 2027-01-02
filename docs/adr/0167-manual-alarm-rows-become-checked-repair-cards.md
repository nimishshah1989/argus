# 0167 — A manual's alarm rows become repair cards, shown step by step only once a person has checked them

Date: 2 Jan 2027 · Decided by: Nimish (project thread "Turn manuals into guided repair help", 2 Jan 2027 07:07 UTC:
"this looks good ... if the council also gives a go ahead, then go ahead and start building this"), after an expert
council (maintenance head, night-shift fitter, machine safety engineer, technical-documentation expert, scale
sceptic) said go with changes. Design: https://claude.ai/artifact/1f9hFH3pUGzFV7wcy85t3i. Builds on ADR 0166.

## Context

Find a fix shows a manual's alarm row as it was read. On the live FMH-500 manual the answer for alarm 1090 put the
conditions that raise the alarm (arm positions for 40- and 80-tool magazines) under "What to do", printed sensor
states such as X15.2=X14.7=1 as prose, and said nothing about whether a step needs the power on, a guard open or an
electrician. Published studies of plain passage search over troubleshooting manuals found the right procedure in the
top four results 41% of the time for well-phrased questions and 19% for vague ones (Rossi et al., ICSE-SEIP 2026).
Aviation (S1000D fault isolation), car repair (confirmed fixes per fault code) and iiRDS/DITA all type the content
first: a fault, its conditions, its checks and remedies, who may do them, and which product variant they apply to.

## Decision

1. **The card lives on the row.** An alarm (later a signal) row in `document_chunk` carries `card` (typed JSON,
   version 1: meaning, conditions, steps, each signal with code, sign and expected value, each line's language and
   whether it was translated) and `card_status`: `read`, `checked` or `blocked`. No new table: the row already holds
   the code, page, manual version and `restricted` flag, so the table budget (D17) is kept.
2. **Conditions are not steps.** A line that describes a state ("ATC arm not at middle", "X15.2=X14.7=1") is a
   condition; a line that tells someone to do something is a step. The pure rule is
   `packages/domain/src/repair-cards/card.ts`. A signal whose value the scan dropped ("X16.4=X16.2") has an unknown
   value, never 1.
3. **Safety on every step, set by a person.** Each step has a power state (locked out, powered with guards closed,
   powered with a guard open under supervision), a role (fitter or electrician) and a hazard. They start empty; a card
   is `checked` only when a person has set all three on every step. There is no single safety line for the whole card.
4. **What is shown** (`visibility.ts`): a blocked card shows its code, title and page only. A card's meaning and conditions
   may show while it is only `read`, marked as such. Steps show only on a `checked` card, on a machine it was checked
   on (`card_machine_ids`). A fitter sees an electrician's step as "Call the electrician", never its text.
5. **Blocked, not guessed.** A card is blocked when a code on it (its own alarm number included) or a code's = or ≠ sign is one the
   two readers did not agree on (`document_page.unsure`), when its row is `restricted` (ADR 0166), or when it names a guard or interlock being
   switched off. A blocked card needs a person to release it.
6. **Nothing reorders by itself.** Which check found a fault is logged on close (a later step); the maintenance head
   decides any change of order. 23 tool-changer tickets over several years is too little for automatic ranking.

## Consequences

- Build order: cards written by the reading job (after PR 1367's row splitting), the ticket history join, then a test
  with 2–3 fitters on 10 past tickets before any signal, terminal or check screens. Screens need approved real-app
  pictures first.
- A manual uploaded again gets new rows; a later step carries a person's checks over to rows whose card did not change.
  Done 2 Jan 2027 (`apps/server/src/modules/ai/manuals/cards.ts`): cards are written whenever rows are cut, scanned or
  text. A check is kept only when the card's words and signals are the same apart from its page, and never on a card
  that is now blocked. A scan's cards use the page's unsure codes; a text page has none. An alarm row whose
  "(80-tool magazine)" prefix alarmParts wrote keeps that step as a step for the 80-tool magazine.
- Cards are per company, as manuals are. Sharing checked Fanuc control alarms across companies is a separate decision.
- Checking a card (2 Jan 2027): `PUT /api/v1/manual-cards/:id/check` takes power state, role and hazard for every
  step, in order, and the machines the check holds for; `GET /api/v1/manual-cards/:id` shows the card whole. Both need
  `manuals.manage` (the maintenance head) until the plant says who checks cards. A blocked card is refused (409); a
  check that does not name every step exactly once, or leaves a hazard blank, is refused (400).
