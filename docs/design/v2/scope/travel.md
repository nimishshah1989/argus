# Travel claim: coverage (S97, ADR 0420)

No v1 page: travel claims are new. The source compared is the plant's paper LOCAL CONVEYANCE REPORT (columns date,
from, to, mode, km, Rs/km, amount; boxes Received by, Checked by, Approved by, Any remark) and Nimish's asks of
1 Jan 2027. v2: `screens/v2/travel/`, at `/desk/travel` (my month), `/desk/travel/team` and
`/desk/travel/claims/:id`, reached from Desk › My requests › New request › Travel and from the Actions board.

## Coverage

| Item (paper form or ask)                                      | Source | v2      | Where in v2                                                                                              |
| ------------------------------------------------------------- | ------ | ------- | -------------------------------------------------------------------------------------------------------- |
| Date, From, To                                                | paper  | same    | Log a trip form; trips table                                                                             |
| Mode (number of times the trip was made)                      | paper  | same    | "Times" in the app; the PDF keeps the paper heading MODE, which holds counts (1, 2, 3) on the plant form |
| K.M., Rs per km, Amount, totals                               | paper  | same    | Trips table and the PDF; amount = times × km × rate of that day                                          |
| Fixed rates for 2-wheeler and 4-wheeler, editable in Settings | ask    | same    | Settings › Travel rates (₹3.75 and ₹7.00 to start), head and admin                                       |
| A trip keeps the rate of its day                              | ask    | same    | Rate stored on each trip when saved                                                                      |
| Checked by, Approved by                                       | paper  | same    | Company approval steps (shared with leave); the PDF prints who signed and when, by step position         |
| Received by                                                   | paper  | partial | Left blank on the PDF for the accounts person's hand; not signed in the app                              |
| Any remark                                                    | paper  | same    | Remark box before sending; printed on the PDF                                                            |
| The printed form                                              | paper  | same    | Download form: PDF in the paper layout, title "LOCAL CONVEYANCE REPORT"                                  |
| Under the Desk, no long sub menu                              | ask    | same    | One New request button in My requests (Leave / Travel); no Travel buttons elsewhere                      |
| Who signs, in order, set by the company                       | ask    | same    | Settings › Approvals › Travel claims (the same steps editor as leave)                                    |
| Approver sees what waits                                      | ask    | same    | Actions › Waiting on you card, opens the claim                                                           |
| Supervisor files for a worker without a login                 | added  | same    | "For:" picker; their send signs the first step when that step lets a supervisor sign, same as leave      |
| Team view with Excel                                          | added  | same    | Team travel claims page, Download Excel (By person, Every trip)                                          |
| Shared floor logins                                           | rule   | none    | No travel for shared logins (refused by the server)                                                      |
| Bill photo                                                    | ask    | later   | Expense claim, its own release                                                                           |

## Polish, 1 Jan 2027 (Nimish approved the new look, card 12:10 UTC)

| Item                      | Source               | v2   | Where in v2                                                                       |
| ------------------------- | -------------------- | ---- | --------------------------------------------------------------------------------- |
| Claim status              | Nimish, 1 Jan polish | same | status pill and one line on the month line; only Sent back stays a red notice     |
| For picker and team rates | Nimish, 1 Jan polish | same | on the month line, right side                                                     |
| Remark, worth and Send    | Nimish, 1 Jan polish | same | one row under the trips                                                           |
| Claim page head           | Nimish, 1 Jan polish | same | back link, month as the heading, status; remark in the trips card sub line        |
| No trips yet              | Nimish, 1 Jan polish | same | one line in the trips card ("No trips in December yet. Log the first one above.") |
| Phone Total row           | Nimish, 1 Jan polish | same | "19 ₹73.13" reads apart, empty cells hidden                                       |
