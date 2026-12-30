# 0384 — An online value is proved by its page, not by the search's citation list; the plate task avoids login words

Date: 30 Dec 2026 · Thread "Add machines from photos". Amends ADR 0383 item 4 (a value is kept only when its page is
one the search cited) and nothing else. Nimish's rule stands: "we cant afford to have any source less data" (05:05Z).

## What the live demo test showed (30 Dec, ~06:30Z, release c9bbe04)

- Lookup of Haas VF-2 and DMG Mori NLX 2500: Nova wrote correct values (VF-2 travels 762/406/508 mm, 8,100 rpm) with
  page links, but returned **no citations**. Nova attaches citations only to prose; when it answers in JSON, as asked,
  the citation list is often empty. Every value was thrown away.
- Mazak Quick Turn 250: Nova filled specs it did not find with `null` value and url; the whole answer was refused.
- Plate photo: never sent. The redaction scan found the demo's floor login `floor` in the plate task's fixed words
  ("factory floor", "a floor") and stopped the call as a leak.

## Decision

1. **The citation list no longer decides.** A value is a candidate when its url is a real https page and it carries a
   quote. The server opens the page (ADR 0383 page check: public address, size and time limits, HTML, text or a
   readable PDF) and keeps the value only when the page names the model and prints the figure with its unit. That
   check is the proof; a citation was never proof (Nova cited pages that disagreed with its own value).
2. **First backed value per spec wins**, maker's page first, then other pages, then listings. A candidate whose page
   does not back it no longer blocks a later candidate for the same spec.
3. **Entries with no value or no url are skipped** before the answer is checked, so one empty entry no longer throws
   away the rest.
4. **The plate task names no common login word** (floor, board, desk, plant, operator, admin): the scan of the fixed
   task text stays, so the task is worded around it.
5. Prompt versions move to `plate.3` and `lookup.3`, so a model that failed under the old rules can be looked up again.

## Cost

A value now needs one page fetch even when the search cited nothing; pages are fetched once each, so a lookup still
opens at most a handful of pages.

## Addendum (30 Dec, coordinator review): sister models on one page

6. **A value from a page that also names a sister model is kept only when it is tied to the exact model.** A sister
   is a model of the same family written with the same letters and a different number or suffix (VF-3 or VF-2SS
   beside VF-2; NLX 2500SY beside NLX 2500). When the page names one, a figure counts only when the nearest model
   named before it is the exact one. Tables that list models side by side then give blank, never another model's
   value: a wrong value with a real link looks trustworthy, blank does not. A model with no letters-then-number shape
   has no detectable family and keeps the plain rule.

## Addendum (30 Dec, after the demo re-test): lookup hidden, serial always checked by a person

7. **The online lookup is hidden on every site** until it can prove values. Re-test on 57e7a43: 0 values kept for
   Haas VF-2, Mazak Quick Turn 250 and DMG Mori NLX 2500. Haas's right values sat behind a bot check the server cannot
   pass, and the other two came with invented addresses and impossible values. Nimish's rule (05:05Z, "we cant afford
   to have any source less data") decides it: no unchecked values. The deploy scripts no longer write `AI_LOOKUP`, so
   the server reports the lookup off and the screen goes from the plate straight to saving. The keys stay stored.
8. **The serial number always starts unticked**, with "Check against the photo", however clear the reader says it
   is: on a real plate it read an overstamped digit as certain.
