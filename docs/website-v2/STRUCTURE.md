# Uptimo website v2: structure (information architect, 30 Dec 2026)

Inputs: BRIEF.md, claims.md, STORY.md, guide-outline.md, screenshots/INDEX.md, every file in /home/user/site/screens viewed. STORY.md (new, story lead) decides words and order of ideas; this file decides pages, sections, screens and motion. Where they disagree on a headline, STORY wins; on layout, this file wins.

## 1. Site map

| Page                          | File              | Reader                              | Job                                                         |
| ----------------------------- | ----------------- | ----------------------------------- | ----------------------------------------------------------- |
| Home                          | index.html        | owner, plant head, enterprise buyer | The whole story in one scroll; routes to depth; Book a demo |
| A breakdown, minute by minute | how-it-works.html | everyone                            | One VC-07 breakdown from report to closed to "never again"  |
| On the floor                  | floor.html        | operators, technicians              | Report, follow, repair, close; emergency; phone-free shift  |
| Supervisors                   | supervisors.html  | maintenance supervisor / head       | Run the shift: board, clocks, ladder, team, pocket view     |
| Engineers                     | engineers.html    | maintenance / reliability engineer  | Why machines stop; history, fixes, spares, machines         |
| Management                    | management.html   | plant head, owner                   | Today, where to act, rupees, reports, audit, trust          |
| The Desk                      | desk.html         | maintenance team                    | Every Desk tab; one ticket, the whole story                 |
| Chat                          | chat.html         | everyone                            | Rooms, notices, machine and ticket chats; message to ticket |
| Planned maintenance           | pm.html           | heads, production                   | Plan once, agree with production, do it at the machine      |
| Who did what                  | attribution.html  | heads, management                   | Every step has a name and a time                            |

FAQ and Book a demo stay on the home page (index.html#faq, index.html#interest). Every page ends in the CTA band pointing to #interest.

**Attribution is its own page AND a recurring strip** (component C12) on every role and product page: the owner named it as a capability to be "shown properly", and its proof (ticket history, time split, hand-overs, owners on actions, read ticks, audit trail, approvals) is too varied for one section, while the strip keeps it visible wherever work happens.

**Top navigation**

- Desktop (≥1024): logo (home) · How it works · For your team ▾ (On the floor, Supervisors, Engineers, Management) · Product ▾ (The Desk, Chat, Planned maintenance, Who did what) · Questions (index.html#faq) · [Book a demo] button (index.html#interest). Each ▾ opens a two-column panel: page name + one line each, keyboard and click (not hover-only), Esc closes. Header sticky, 64 px, current page marked.
- Phone (<1024): logo · [Book a demo] (small) · menu button. Menu = full-height sheet: How it works; group "For your team" (4); group "Product" (4); Questions. Rows 56 px tall. Book a demo pinned at the sheet bottom. Focus trapped while open.
- Footer on every page: same two groups + contact (Bhaven, tel, WhatsApp, email) + "Screens show an invented demo company."

## 2. Page skeletons

Notation: **job** = what the reader believes after it · **layout** · **screens** · **motion**. Screens are whole files from /home/user/site/screens. "Spotlight" = a ring drawn over part of a whole screen, never a crop. Captions never quote clock times (captures disagree: 20:38, 21:36, 08:38 pm); say "minute 0", "a few minutes later".

### index.html

1. Hero. Job: this is about keeping machines running, and it is real software. Layout: split, text left (h1, one line, Book a demo + "See a breakdown, minute by minute"), right: phone + laptop pair. Screens: p-report-sent, d-ticket. Motion: F1-mini, a 4-beat loop (report sent → Desk shows the ticket → state chip Stopped → In progress → Running again), plays twice then rests. The CSS-3D plant retires (it covered its own labels and showed no product).
2. First principle. Job: a factory earns only while machines run; three ways to earn more. Layout: three text columns, no pictures, short. Motion: none.
3. A breakdown, minute by minute (short). Job: the loop works without anyone walking. Layout: flow animation F1 (5 steps) + link to how-it-works.html. Screens: p-report-filled, d-ticket, p-tech-desk, p-running-again, p-close-form.
4. Who it is for. Job: everyone has their own screen. Layout: 4 role cards (C9). Screens: p-report-step2, d-board, d-fix, d-today.
5. Where the money goes. Job: each daily loss has a specific fix. Layout: 6 before/after rows (C10), STORY table rows 1–6 (row 7 is on management). Screens: d-tv, d-fix, d-deskpm, d-spares, d-services (only after recapture; else row 5 is text-only), d-compare. Each row links to its page.
6. Inside the product. Job: there is depth behind this. Layout: 4 tiles (Desk, Chat, Planned maintenance, Who did what), each a whole screen + one line. Screens: d-desk, p-machinechat, d-deskpm, d-ticket-facts.
7. Put your own numbers in (calculator, C17). Job: the reader prices their own lost hours.
8. Proof strip (C11). AWS Mumbai; each company's records kept apart; audit trail; works in the phone's browser; setup from Excel; audit pack in PDF and Excel.
9. Where Uptimo is going (C18, "Planned").
10. Questions (FAQ, C16) #faq.
11. Book a call and a live demo #interest (form unchanged, honeypot kept).

### how-it-works.html

1. Hero. Job: one breakdown, start to finish. Layout: h1 + the loop Report → Respond → Repair → Improve as a 4-node line. Motion: nodes light in order once.
2. Minute 0: the operator reports. Layout: phone tour (C5). Screens: p-report-find, p-report-step2, p-report-filled, p-report-sent. Motion: steps advance with scroll; "Machine has stopped" step starts a downtime clock chip.
3. Who is told. Job: the right people know without a phone call. Layout: animated diagram (fan-out from the report to technicians and supervisors with alerts on; "Running, needs support" shown not pushing) + whole d-tv below. Motion: F1 alert fan-out.
4. A technician takes it. Layout: split, laptop d-ticket (spotlight Start work) beside phone p-tech-desk (spotlight Acknowledge / Restore clocks). Motion: clock chips count down.
5. If nobody takes it. Job: it climbs the ladder by itself. Layout: ladder animation + laptop d-ladder; phone p-running-again (spotlight "Escalation · L4 waiting").
6. Running again, then closed. Layout: phone trio (C6). Screens: p-running-again, p-close-form, p-tech-ticket. Motion: state chip In progress → Running again → Closed.
7. The record. Layout: laptop d-ticket-facts (spotlights: Minutes bar, Full history). Link attribution.html.
8. The next day: improve. Layout: screen tour (C3) d-fix, d-problems, d-whywhy. Link engineers.html.
9. C12 strip, C13 CTA.

### floor.html

1. Hero: split, text + phone p-floor (spotlight Report a problem, Speak, SOS).
2. Report in three steps: phone tour p-report-find, p-report-step2, p-report-filled, p-report-sent. Job: three taps, no form.
3. Say it in your language: split, phone p-report-filled. Motion: a spoken Gujarati line (diagram bubble) becomes English text in the box. Copy: screens are English; only speaking is multilingual.
4. Follow what you reported: split, p-floor-mine. Note "Other work" (fan, light, air line) as a line, pointing at p-floor.
5. The technician's day: phone tour p-tech-desk, p-tech-ticket, p-running-again, p-close-form. Job: every job has its clock and its next button. Mention day report PDF.
6. Find a fix on the phone: split, p-tech-ticket (spotlight "Last time on this machine", Find a fix).
7. Planned work seen from the floor: split, p-floor-pm + p-tech-pm (two phones). Link pm.html.
8. Chat on the floor: two phones p-chatlist, p-machinechat. Link chat.html.
9. The emergency button: split, p-emergency. Motion: ring fills over 3 s, then fan-out to "everyone at work who has Uptimo". Copy from claims.md, word for word.
10. Phone-free shift ("In testing" tag, "Android 11 and later. There is no iPhone version."): diagram, no screen until captured: gate code that changes every 30 s → four statuses (On the floor, On a break, In the phone area, Checked out) + a "Never sent" list.
11. C12, C13.

### supervisors.html

1. Hero: full-width TV frame d-tv + h1 above. Job: the whole shift at a glance.
2. Live board: laptop d-board (spotlights: four counts, running 34 of 36, every machine).
3. The Desk in one look: laptop d-desk → link desk.html.
4. Clocks per severity: laptop d-sla (spotlight severity matrix). Job: set once, then every ticket carries its own deadline.
5. The escalation ladder: ladder animation (step 1 after acknowledge time → repeat every 30 min, 3 times → next person) + laptop d-ladder.
6. Who is on what: screen tour d-team, d-workflow (hand-overs, paused, nobody started).
7. Actions with an owner: laptop d-actions (spotlight "Give to someone").
8. Approvals: laptop d-approvals. Job: corrections need a second person.
9. In your pocket: phone trio p-head-today, p-tech-desk, p-running-again (p-head-board and p-head-ticket only after good-day retake).
10. C12, C13.

### engineers.html

1. Hero: split, text + laptop d-fix.
2. Why machines stop: screen tour d-log, d-problems, d-whywhy. Job: the repeat offenders are named, with hours.
3. The fix that worked last time: laptop d-fix + phone p-tech-ticket side by side.
4. Each machine's own page: laptop d-machine (spotlight nameplate, age; copy says nothing about energy).
5. Compare two machines: laptop d-compare.
6. Machines and the floor: screen tour d-machines, d-map.
7. Spares: laptop d-spares. Copy: stock, minimums, used parts come off stock, SAP stock file in / consumption file out; no "alert".
8. Planned maintenance quality: laptop d-pmana → link pm.html.
9. Setup from Excel templates: text + list, no screen.
10. C12, C13.

### management.html

1. Hero: split, text + laptop d-today.
2. What needs you now: screen tour d-action-center, d-team-focus. Job: ranked, with owners and hours at stake.
3. Rupees, your way: text + d-compare (spotlight ₹ figure). One machine-hour figure set once; only heads see rupees.
4. Month end without the weekend: screen tour d-monthly, d-annual (PDF, Excel).
5. The audit pack: laptop d-audit after retake #10 (until then text only); wording from claims.md.
6. A wall screen everyone reads: TV frame d-tv.
7. Who sees what: laptop d-people. Job: access is controlled.
8. Trust: proof strip (C11) with AWS Mumbai, records kept apart, audit trail, approvals.
9. Where Uptimo is going (C18).
10. C12, C13.

### desk.html

1. Hero: h1 + full-width laptop d-desk.
2. Every tab of the Desk: tab tour (C7). Open d-desk, PM d-deskpm, Team d-team, Chat d-deskchat, Actions d-actions, Live d-board. Mine and Report tabs appear greyed "not shown" until captured (or omitted from the bar).
3. One ticket, the whole story: tall-page scroller (C4) on the full ticket page (missing capture #2; interim: screen tour d-ticket then d-ticket-facts). Steps: problem; note against the machine's average; Start work / Send on WhatsApp / Find a fix; last time on this machine; facts; minutes bar; full history; who worked on it; team chat.
4. A breakdown arriving: F1 flow centred on the Desk (ticket appears in Breakdowns, taken, moves to Team now). Uses d-desk, d-ticket, d-team.
5. Find a fix from the ticket: laptop d-fix.
6. C12, C13.

### chat.html

1. Hero: split, text + phone p-machinechat.
2. Four kinds of chat: four whole screens in a row (C6 at 4): p-chatlist (one-to-one, rooms), p-notices (announcement-only room), d-deskchat (team room on the Desk), p-machinechat (machine chat). Copy: "instead of personal WhatsApp groups".
3. A message becomes a ticket: F2 flow. p-machinechat with spotlight on Raise ticket → diagram (message bubble folds into a ticket card: machine, words, Stopped / Running) → the ticket (missing capture #3; until then the flow ends on the diagram card, never on an unrelated ticket screen).
4. The same conversation on the Desk: laptop d-deskchat (spotlight "Read by 2 of 10").
5. Before/after row: personal WhatsApp group vs chat inside Uptimo (stays with the machine; whoever opens a ticket's chat reads it from its first message). "Send on WhatsApp" mentioned as sending ticket text only.
6. C12, C13.

### pm.html

1. Hero: h1 + full-width laptop d-deskpm.
2. Plan once per machine type: laptop d-pmtypes. Job: one start date fills the year.
3. Agreed with production: F3 flow over the six Desk PM columns (Waiting for production → Approved → Scheduled → Being worked → Waiting for sign-off → Done), a card moving column to column; then whole d-deskpm. Phone p-floor-pm: production writes what maintenance should also look at.
4. See where the load piles up: screen tour d-pmdates, d-pmcal.
5. At the machine: phone p-tech-pm (checklist phone screen once captured).
6. How well it was done: laptop d-pmana.
7. AMC, warranty, legal tests, calibration: laptop d-services after recapture; until then text + reminder diagram (date → lead days → owner reminded).
8. C12, C13.

### attribution.html

1. Hero: split. Left h1. Right: animated ticket timeline (Reported, Started, Paused: waiting for a spare, Running again, Closed with report; each line a name and a time) drawn as HTML, mirroring the app's Full history. Beside it the real d-ticket-facts.
2. Every minute accounted for: phone p-close-form + laptop d-ticket-facts (spotlight Minutes bar: hands on / waiting / not started).
3. Hand-overs and pauses have names: d-workflow.
4. Every action has an owner: screen tour d-actions, d-team-focus.
5. Read by whom: d-deskchat (read ticks).
6. Changes to records and settings: screen tour d-audit (only after retake #10), d-approvals.
7. Who pressed the button: p-emergency ("the alert says who pressed it").
8. Day reports: d-team (Download team day report) + technician day report PDF line.
9. C13.

## 3. Components

| #   | Component                                                                                 | 1440                                                                                                                                   | 1920                   | 390                                                                                       | Reduced motion                                |
| --- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------- |
| C1  | Header + nav                                                                              | as §1                                                                                                                                  | same, content max 1360 | menu sheet                                                                                | no slide; instant                             |
| C2  | Hero split                                                                                | 5/7 columns, top-aligned                                                                                                               | same, max 1360         | stacked: text, then visual; gap 24                                                        | F1-mini shows final frame                     |
| C3  | Laptop screen tour                                                                        | screen 760 px wide + step list 360 px, steps sticky beside screen, click or scroll swaps screen (200 ms crossfade) and moves spotlight | screen 880             | step chips above, whole screen full width, swipe; tap opens C14                           | no crossfade, spotlight static                |
| C4  | Tall-page scroller                                                                        | laptop frame 16:10, full-page capture scrolls inside to each step's position                                                           | same                   | steps become cards each with the frame scrolled to that position (static image positions) | jumps, no scroll animation                    |
| C5  | Phone tour                                                                                | sticky phone 320 px wide, steps scroll beside it                                                                                       | phone 360              | horizontal scroll-snap, one phone 300 px + caption under                                  | all phones shown in a row/stack               |
| C6  | Phone row (2–4)                                                                           | phones 280–300 px, gap 32, captions top-aligned                                                                                        | 320 px                 | scroll-snap row, 280 px, next one peeking 32 px                                           | static                                        |
| C7  | Tab tour (Desk)                                                                           | HTML tab bar copying the Desk's eight tabs above C3 frame                                                                              | same                   | tab bar scrolls sideways                                                                  | instant swap                                  |
| C8  | Flow animation (F1 report→closed, F2 chat→ticket, F3 PM, ladder, emergency ring, fan-out) | runs once at 40 % in view, ~6 s, Replay button, pauses off-screen, never loops forever                                                 | same                   | same, vertical layout                                                                     | all steps shown as a numbered static sequence |
| C9  | Role card                                                                                 | 4 across, whole phone/laptop screen on top, 3 lines, link                                                                              | 4 across, wider        | 1 column, screen beside text (screen 120 px)                                              | —                                             |
| C10 | Before/after row                                                                          | 3 columns: today / what changes / what you get + whole screen in 4th column                                                            | same                   | stacked, screen last                                                                      | —                                             |
| C11 | Proof strip                                                                               | 6 items, icon + 1 line, no numbers                                                                                                     | same                   | 2 columns                                                                                 | —                                             |
| C12 | Who-did-what strip                                                                        | one line + three facts (e.g. "Reported by", "Started by", "Closed by") + link to attribution.html                                      | same                   | stacked                                                                                   | static                                        |
| C13 | CTA band                                                                                  | text + Book a demo + WhatsApp                                                                                                          | same                   | stacked, full-width buttons                                                               | —                                             |
| C14 | Lightbox                                                                                  | click any screen: full size, Esc/close, focus returns                                                                                  | same                   | full screen, pinch zoom                                                                   | no zoom animation                             |
| C15 | "Demo company" tag                                                                        | on every screen frame, bottom-left, 13 px                                                                                              | same                   | same                                                                                      | —                                             |
| C16 | FAQ                                                                                       | accordion, native details/summary                                                                                                      | same                   | same                                                                                      | —                                             |
| C17 | Calculator                                                                                | inputs left, result card right, same height; empty state shows "₹ —" and the label on one baseline                                     | same                   | stacked                                                                                   | no count-up                                   |
| C18 | Planned list                                                                              | 3 × 2 grid, "Planned" tag                                                                                                              | same                   | 1 column                                                                                  | —                                             |
| C19 | Next pages                                                                                | two links at page end to the next pages in the story                                                                                   | same                   | stacked                                                                                   | —                                             |

Spotlight: a 2 px ring in the accent token plus a dimmed overlay outside it, positioned in % of the image so it holds at any width. Hidden below 600 px if the ring would be under 24 px tall.

Phone-width rule for laptop screens: a 1600 px screen at 358 px is not readable. On phone every laptop screen is tap-to-zoom (C14), and the step text carries the meaning. Where a phone screen of the same thing exists, show the phone screen instead.

## 4. Layout rules

1. **No tall gaps.** A split section's picture and text must be within 25 % of each other's height. If the picture is shorter, stack (text, then picture full width) or move the step list beside it; if the text is shorter, make the text column sticky. Never pad a short column.
2. **Whole screens only.** Every image is a whole file from /screens in its device frame at its own aspect ratio (no object-fit: cover, no fixed-height boxes, no overflow: hidden on the image). Pointing at a part = spotlight. A capture shows nothing past the frame edge.
3. **Columns share a first line.** All grids align-items: start; headings in adjacent columns sit on the same baseline; captions sit at the top of their screen, not the bottom.
4. **One spacing scale:** 4, 8, 12, 16, 24, 32, 48, 64, 96, 128 (tokens). Section padding: 96 top/bottom at 1440, 128 at 1920, 56 at 390. Heading to body 16; body to visual 32; between cards 24 (16 on phone).
5. **One type scale:** 13 tags/labels · 15 captions, steps · 17 body · 19 lead · 22 card title · 26 h3 · 32 h2 on phone, h1 on phone · 46 h2 desktop · 56 h1 at 1440, 64 at ≥1680. Line height 1.5 body, 1.15 headings. Body never below 17 on phone; nothing below 13 anywhere.
6. **Widths:** text measure max 680 px; content 1200; wide (screen tours, TV) 1360. Nothing stretches past 1360 at 1920.
7. **Readable on phone:** 16 px side margins; tap targets 44 px; no horizontal page scroll (only inside C5/C6 rows, with peek).
8. **Motion only shows how the product works**; each flow names its step in text too, so a still reader gets it.
9. **Images:** width and height attributes on every img (no layout shift); loading="lazy" below the first screen; device frames are CSS, not images.
10. **Every screen** carries C15 and alt text saying what the screen shows.

## 5. Screens to capture (build flags these, does not wait)

1. Desk "Open" with one fresh, unstarted breakdown (d-desk shows nothing waiting; F1 needs the Desk lit up).
2. A whole closed ticket page (laptop, 1200 wide, full height): Full history with every step and name, Who worked on it filled, time split, AI "Likely causes" card switched off (w-ticket.png shows a "no AI key" sample answer: do not publish).
3. Machine chat → "Raise ticket" → the resulting ticket (phone), same machine and words.
4. Desk tabs Mine and Report.
5. PM checklist being ticked at the machine (phone), and production confirming a PM date (phone or laptop).
6. Services with demo AMC / warranty / calibration lines (d-services shows 0 lines).
7. Phone-free shift (Floor app, in testing): gate code scan; office view of statuses.
8. Good-day retakes of p-head-board (shows an 11 h wait) and p-head-ticket (1 d 3 h down).
9. One VC-07 run in a single session (STORY.md open item 1): report, ticket, technician phone, running again, close form, full history, all on the same ticket number. Until then, p-running-again and p-close-form (GR-01) are captioned "the same steps on another stop".
10. d-audit with its "What this page is" band hidden (it says "Every change made in the app", which claims.md forbids; cropping is not allowed).
11. Optional: p18 close report (spares used, follow-up task) converted to webp from screenshots/phone/p18-close-report-form-full.png for floor and attribution.
