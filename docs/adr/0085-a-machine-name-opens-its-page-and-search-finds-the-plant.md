# 0085 — A machine name opens its page, and the search finds the plant

**Status:** proposed (14 Dec 2026); accepted 15 Dec 2026 (Nimish: "you have my approvals for all screen ... get them all live"). **Follows:** Bhavin's tool v10.5.6 (Machine Details, Machine Breakdowns, Machine history, the search box), 14 Dec transcript, Nimish's decision of 14 Dec 17:19Z ("Bhavin's tool is the spec").

**Context.** A machine chip opened a drawer with an "Open full page" link, so reaching a machine took two clicks, and the header search listed pages only. Bhavin's tool opens the machine first and searches machines first.

**Decision.**

1. A machine named anywhere (chip, table row, map square, a row behind a figure) is a link to `/analytics/machines/<id or code>`. There is no machine drawer for a login that may open the desk. An old `?drawer=machine:X` link redirects to the page. Cell, person and decision keep the drawer.
2. Operator and the shared board login keep the drawer they had: the page is not theirs, and a link must never land on a refusal.
3. The machine page reads in Bhavin's order: identity and status, nameplate, open work, breakdown history (longest stop first, with the "few stops make half the downtime" line the kit draws), PM, spares used, people who worked on it, then analysis (reliability fit, record completeness, cell moves).
4. A technician gets the work alone (identity, status, open work, breakdown history, people) from the plant's tickets; the engine's figures stay with the roles that read analytics.
5. `GET /api/v1/search?q=` finds machines (code, make, model, cell), tickets (number, problem) and people, tenant-scoped; `searchScope` in the domain says who gets which group (board: nothing; people only for analytics roles). The header lists the groups above the pages; Enter opens the top hit, even when pressed before the answer arrives. General Work tickets are left out while the feature is off.

**Consequences.** Back from a machine page returns to the list, but in-page state that lived only in memory (a table's page, an open fold, a filter chip) is reset, where the drawer kept it. The breakdown history reads the 200 most recently touched tickets of the machine and says so when there are more. A person hit still opens the person drawer on Team Focus.
