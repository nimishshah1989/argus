# 0086 — The menu is seven floor words

**Status:** proposed (14 Dec 2026); accepted 15 Dec 2026 (Nimish, same message). **Replaces:** the five-question rail of ADR 0072 decision 5 and ADR 0078 decision 2 (the tab rule of ADR 0078 decision 1 stays). **Follows:** 14 Dec transcript 11:17 to 12:27 (menu label in floor words, the question as the page's tagline).

**Decision.** The rail names seven entries in the floor's words, in this order: Today, Machines, Breakdowns, PM, Spares, Team, Reports, then Desk. Each entry keeps the question it answers as one quiet line above its pages and as the name of its tab row. Breakdowns opens on the breakdown log. The PM calendar moves from Team to PM. An entry with one page draws its question and no tab row. An entry with no page yet (Spares, until the spares module lands its screens) is not drawn. No route changes. The search hints a page with its menu word ("Screen in Breakdowns").

**Note (15 Dec, merge onto main).** The manpower planner (ADR 0100) landed after this was written. It stays under Team as its second tab (`needs: planner.view`), so Team draws a tab row of Manpower and Manpower planner; PM holds the PM calendar alone.
