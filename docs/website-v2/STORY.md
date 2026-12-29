# Uptimo website v2: the story (story lead, 30 Dec 2026)

This is the story for the website, not the final words or layout. It is written for the people doing the site structure, copy, motion and checks. Every capability named here is in claims.md or guide-outline.md. Where a screen shows something they don't cover, this file says so.

## 1. Promise and spine

**Promise:** Uptimo gives every machine stop and every planned job a name and a clock, from the operator's phone to the plant head's desk. Your plant then runs maintenance from a record, not from memory and phone calls.

**First principle, said once and early:** a factory earns only while its machines run. Everything after that hangs on one of three things: keep machines running, get a stopped one back sooner, or spend less doing both.

**The reader's path. Each page sits on one of these five beats:**

1. **"This is my plant."** The losses they already live with: the stop nobody reported, the same fault for the third time, the PM skipped because production was busy. Then their own arithmetic: what an hour of stopped machines costs them, worked out in a calculator that starts blank.
2. **"Show me how it works."** One breakdown on VC-07, watched from start to finish on real screens (section 4). This is the proof. It comes before any list.
3. **"What does each of my people get?"** Floor, supervisors, engineers, management. Each page opens on that person's bad day and ends on what is now in their hands.
4. **"Does it hold together?"** The depth the owner named: the Desk, chat, tickets raised from chat, a name on every step, and PM scheduling.
5. **"Can I trust them with my plant?"** Hosted on AWS in Mumbai, with each company's records kept apart. Setup from Excel templates. Runs in the phone's browser. Plans ahead are marked "Planned". Then book a demo with Bhaven.

Every scene follows the same order: what happens today, then what it costs, then what changes, then what they get. The feature's name comes last and small, or not at all.

## 2. The cast

All names are from the demo company's screens. The screens give a job title only for Aarush ("Operator"); the other roles below are our reading, so captions must not attach a job title to a name.

| Person                                                            | Bad day today                                                                                                                          | What changes                                                          | What they get                                                                                | Proof (true today)                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Operator** (Aarush C)                                           | The machine stops. He walks off to find someone, or calls a busy number. Nothing is written down, and later someone asks "since when?" | He reports from his phone in three steps, or says it out loud.        | He knows maintenance has it, and who.                                                        | Three-step report: machine, then "Machine has stopped" or "Running, needs support", then what is wrong. He can speak it in Gujarati, Hindi or English and it is written in English. A shared phone asks "Who is using this phone?". My complaints shows their status. Upcoming PM has "Write a request". Emergency button. |
| **Technician** (Zubin K, Ojas M)                                  | Jobs come by shouting, calls and the WhatsApp group. Nothing records his work.                                                         | His tickets and their clocks are on his phone.                        | He knows what is his and what fixed it last time, and gets a day report with his name on it. | My tickets with acknowledge and restore clocks. Start, pause, "Machine running again". Find a fix. Close form. Spares used come off stock. Day report PDF. Updates queue without signal.                                                                                                                                   |
| **Supervisor / maintenance head** (Tarak P)                       | The phone never stops. He can't see which stop has waited longest or who is free, and the register gets filled in from memory.         | One screen shows what is down, who has it, and what is past its time. | He stops chasing and decides.                                                                | The Desk. Clocks per severity and an escalation ladder he sets. Wall board on a TV. Team now. Production's agreement on PM dates.                                                                                                                                                                                          |
| **Engineer** (Ivaan D, whose earlier fix shows on VC-07's ticket) | The same fault comes back, and the last fix lives in someone's head.                                                                   | Every repair stays on the machine, with what was done.                | Repeat faults found and given an owner.                                                      | Machine history and "Last time on this machine". Find a fix, which shows similar breakdowns and what was done each time. Problem analysis, why-why, actions with an owner, compare machines. AI likely causes is a pilot only.                                                                                             |
| **Plant head / owner** (unnamed; don't invent a name)             | Month end means chasing registers. "Which machine costs us most?" has no answer. Audits eat days.                                      | The figures come from the records the floor creates.                  | Repair, replace and budget decisions, and month-end time back.                               | Today (machines down now, PM due, actions open). Hours lost by machine and by problem, priced at what one machine-hour earns (only heads see rupees). Action Center, Team Focus. Monthly and annual reports in PDF and Excel. Audit pack. AMC, warranty and legal-test reminders.                                          |

## 3. The capability stories

Each story has a one-line before and after, then the order that motion plays it in on real screens. Motion shows how the product works. It never decorates.

**The Desk ("desk unleashed").** _Before: the head's day runs on calls and a register. After: one screen shows what is down, who has it, and what is late._
Watch: (1) Counts at rest. (2) A stop arrives: Down ticks up, and VC-07 heads the Breakdowns card, which lists the longest wait first. (3) A technician takes it, and Team now shows 1 on a job. (4) "Open tickets past their clock" explains what happens when time runs out. (5) Short cut-ins of the PM, Chat, Actions and Live tabs. Screens: d-desk, d-ticket, d-deskpm, d-deskchat, d-actions, d-tv.

**Chat.** _Before: work talk is lost in personal WhatsApp groups. After: it stays with the machine and the ticket, inside your company's Uptimo._
Watch: (1) The chat list: the Maintenance team room and Plant notices. (2) Plant notices is announcement-only, so only its admins post; the ear-protection notice lands. (3) Read ticks: "Read by 2 of 10". (4) VC-07's own chat, with a reply. Say "instead of personal WhatsApp groups", never "replaces". Screens: p-chatlist, p-notices, d-deskchat, p-machinechat.

**Tickets from chat.** _Before: "coolant smell" is said in a group and forgotten. After: one tap turns it into a breakdown ticket._
Watch: (1) Aarush writes in VC-07's chat: coolant smell, machine still running. (2) Read by all; Zubin K replies. (3) Someone taps Raise ticket. (4) The ticket opens with the machine and the words already filled in, and it shows on the Desk. Claimed only for machine chats, not rooms. Screen: p-machinechat (step 4 needs a new capture).

**A name and a time on every step.** _Before: "who was on it?" gets asked after the fact. After: each step carries a name and a time as it happens._
Watch: (1) "Reported by Aarush C" with the time. (2) Taken, and the acknowledge clock stops. (3) Started, or paused. (4) Running again, then closed, with "How the time adds up". (5) The ticket's Full history. (6) Read ticks in chat. (7) The audit trail: who changed a record or setting, when, and what it was before, which downloads as CSV. (8) The technician's day report. Say "changes to records and settings are written to an audit trail", never "every change". Screens: p-tech-desk, d-ticket-facts, p-close-form, d-audit.

**Easy PM scheduling.** _Before: a PM sheet that production overrides. After: dates agreed with production, on a calendar everyone sees._
Watch: (1) A plan per machine type, with frequency and checklist, where one start date fills the year. (2) Production agrees a date and it locks: waiting for production, then approved, then scheduled. (3) The calendar and the "where the PM load piles up" grid. (4) PM on the Desk: scheduled, being worked with the checklist at the machine, waiting for sign-off, done. (5) The floor sees it coming: Aarush's Upcoming PM lists VC-07 for Mon 4 Jan, with "Write a request". Screens: d-pmtypes, d-pmdates, d-pmcal, d-deskpm, p-floor-pm, p-tech-pm.

## 4. The signature story: one stop on VC-07

This one thread runs through every page; each page tells its own role's part. Use minutes since the stop, not clock times, because the screens were captured at different hours.

- **Before.** At the start of the shift, Aarush C notices a coolant smell at VC-07, which is still running. He writes it in VC-07's chat. The message shows "Read by all", and Zubin K replies that he will check the coolant pump at tea break. Raise ticket sits under the message.
- **0 min.** VC-07 stops: "Coolant not reaching the spindle, alarm 2041". Aarush reports it in three steps, and could have said it in Gujarati instead. The downtime clock starts.
- **Moments later.** Technicians and supervisors with alerts switched on are told; never say "instantly". On Tarak P's Desk, Down ticks up. The ticket already shows "Last time on this machine": Ivaan D replaced a proximity sensor, in 30 min. It also offers Find a fix.
- **About 3 min.** A technician takes it. The wall board shows VC-07 being repaired, nobody unstarted, and response today 3 min.
- **Repair.** The acknowledge and restore clocks run. Had nobody taken it, it would have climbed the ladder that Tarak set.
- **Running again.** The technician taps it and closes the ticket: finish time, how the time adds up, part and fault, and the spares used, which come off stock.
- **After.** The full history shows every step with a name and a time. The plant head sees VC-07's lost hours priced at what one machine-hour earns. The engineer sees this repair next to VC-07's earlier ones.
- **Next week.** VC-07's PM is already agreed for Mon 4 Jan. Aarush sees it and writes a request to check the coolant line too.

Each page tells its own part of this story:

| Page        | Part of the VC-07 story                       |
| ----------- | --------------------------------------------- |
| Floor       | From the coolant smell to the report at 0 min |
| Supervisors | From the alert to the machine running again   |
| Engineers   | The earlier repair and Find a fix             |
| Management  | The record afterwards                         |
| PM          | Next week's planned job                       |

## 5. Tone

The voice is calm, exact and serious, like a good plant engineer briefing an owner. Modern-classic: short sentences, one idea per section, no exclamation marks. Simple, never childish.

- **Use:** stop, breakdown, report, take, repair, running again, close, clock, planned maintenance (then PM), agreed with production, record, name and time, the Desk, wall board, room, notice, what one machine-hour earns you, demo company.
- **Avoid:** platform, module, dashboard, analytics, solution, leverage, seamless, revolutionary, AI-powered, real-time, smart factory, Industry 4.0, digital transformation, empower, unlock, instantly, in seconds. Don't put MTTR or MTBF in headlines; say "how long repairs take".

## 6. What we don't claim

- **Results.** No result numbers, percentages, "fewer stops" or ROI.
- **Customers and price.** No customer names (never Cosmos), quotes, testimonials or logos. No pricing.
- **Alerts and emergency.** Don't say "everyone on site is alerted". Never call the emergency button a "safety system".
- **SAP and WhatsApp.** Never say "integrates with SAP". "Send on WhatsApp" only sends the ticket's text, and chat runs "instead of personal WhatsApp groups".
- **Offline and phones.** Never "works offline" (a new report needs signal), "any phone" or "in seconds".
- **Records and audits.** Never "every change is logged". The audit pack supports ISO 9001 / IATF 16949 audits; it is not a certification.
- **Languages.** No translated screens. Languages only cover speaking a report on the floor app.
- **Not live yet.** AI likely causes is a pilot. Sensors, machine signals, energy and production data are "where Uptimo is going", marked Planned.
- **Phone-free shift.** Always tagged "In testing", with "Android 11 and later. There is no iPhone version." Never mention the Play Store.
- **Trial.** It is a copy of the demo company. Notices are announcement-only rooms; there is no separate notice board.

## Open items for STRUCTURE and CHECK

1. **The VC-07 screens come from different runs.** The ticket numbers differ (BD-0558 in d-ticket, BD-0559 in p-tech-desk). p-running-again and p-close-form show GR-01, a late, escalated S1 ticket. Either caption them as "the same steps on another stop", or retake the VC-07 run in one session (best).
2. **Screens are missing.** Nothing yet shows the ticket that the machine chat creates, or VC-07's full history after close. Both need a retake.
3. **d-audit says "Every change made in the app".** That conflicts with claims.md: crop it out.
4. **d-today and d-pmdates show demo figures** (99.16 %, 100.0 %, 1,043 hrs, "Downtime already saved"). Tag them "Demo company" and never caption them as results.
5. **Visible but not in claims, so don't claim them:** the window for editing or withdrawing a chat message, Speak inside chat, and Saanvi W's role.
