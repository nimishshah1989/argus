# 0361 — How setup progress is counted

Date: 29 Dec 2026 · Thread "Set up a company from one Excel". Nimish asked for a "profile complete" table, like a dating app's (80% complete, 90% complete), that shows what has been set up, what is left, and can be clicked.

## Decision

`GET /api/v1/setup/progress` (admin only) gives one line per list and an overall figure.

1. **Must-have lists** (`SETUP_MUST_STEPS`): Segments, Machines, Shifts, People, PM plans. Only these, together with the "Your company" answers, make up the overall percentage. Every other list (groups, floor words, PM checklists, services and any list added later) is shown with its own state and never holds go-live back.
2. **Machines and People** count against the totals the company gave on the "Your company" tab ("55 of 120, 45%"; the figure is rounded down, so it never reaches 100 early). With no total, the list has no percentage. It says "Say how many machines you have", and the overall figure stays at 0 until both totals are given. A number is never guessed.
3. **PM plans**: the machines a full PM plan covers, through either their own plan or their machine type's, out of the machines the company said it has (or those held, if more). The types with no plan are named.
4. **Other lists**: done once they have at least one row. A list the company answered "No" for on the "Your company" tab shows as not kept and counts as done.
5. **Rows to fix**: for each list, the rows its latest load couldn't save. "Ready to go live" means the overall figure is 100 and no list has a row to fix.
6. The overall figure counts rows, not lists: the two totals, one segment, one shift, every machine and person the company said it has, and a PM plan over each of those machines (or over every machine held, if more). Done rows over needed rows, rounded down. An average of lists would let one segment row weigh as much as 120 machines: an empty company that answered the totals and loaded 1 of 40 machines would read 34%. Counted by rows it reads 4%. (Changed the same day, before merge, after the coordinator's check of a 94% that looked nearly done.)

## Consequences

- PM coverage is read through the plant module's published `pmPlanCoverage`, because `machine` and `pm_plan` belong to plant.
- The figures are worked out on each request from counts. A Cosmos-size plant is about 150 machines and 110 people, so this costs a few small queries.
