# Handoff: Travel claims on the Desk (1 Jan 2027)

- Done: the plant's paper local conveyance report as a Desk request (ADR 0420, migration 0170, S92). Trips (date, from, to, times, km each time, vehicle) keep the rate of their day; rates in Settings › Travel rates (₹3.75 and ₹7.00, head and admin). Send a month; signed through the shared approval steps (leave's ADR 0430); PDF in the paper layout; team Excel (By person, Every trip).
- Placement: My requests (leave's page) › New request › Travel; approver's card in Actions › Waiting on you; no Travel buttons on Mine or Team. Shared logins get 403 on every travel route. A supervisor logs "For:" a worker; their send signs the first step their role may sign (same rule as leave, ADR 0431).
- Checked locally as real users (technician, head, supervisor, phone 390 px): 3 December trips at both rates = 82 km, ₹379.00 on the screen, the PDF (before and after approval) and the Excel; no sideways scroll on any page.
- Seed: plan/travel-claims-seed (migration, ADR, S92 pictures, coverage, all test edits). Built on the leave branch; merges after leave PR 1350.
- Unverified: e2e and gallery suites only in CI. Gujarati for the newest travel keys is missing (Gujarati is off product-wide).
- Next: Expense claim as its own release (date, what for, amount, bill photo, same approvals). Claim page back link always goes to the team page. My requests "Asked for" subtitle joins each kind's hint (leave's page), so it shows the travel how-to line.
