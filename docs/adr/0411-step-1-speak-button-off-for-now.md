# 0411 — Step 1's Speak button is off for now; the machine is typed or picked

Date: 1 Jan 2027 · Thread "Fix voice entry of machine names". Pauses the Step 1 part of ADR 0175; ADR 0105/0146
(Speak on the problem box) are unchanged.

## Context

ADR 0175 put "Speak your report" on Floor > Report a problem, Step 1: one voice note read into the machine, stopped or
running, and the problem. On Cosmos, on the day its real users were trained, Nimish tried it and the machine name came
out wrong ("when i am speaking the machine name - its recording something weird"). Nimish, 1 Jan 2027 08:25Z (project
chat, message cmsg_0112h64ymeRGVAFbRAe8d3avX7dacTivGYPDupthJ2wFFA): "we can remove that part for now ; let people
type". His screenshot (08:27Z) names the control: the Step 1 Speak button with the line "Say the machine, whether it
has stopped, and what is wrong". That message is his written yes for the scope cut (screen rule of 20 Nov).

Not diagnosed: the same screenshot shows the Mac saying the chosen microphone (a phone) was not available, so poor
sound may be part of the cause, beside the speech service mishearing spoken codes. Check both before turning it back.

## Decision

1. Step 1 shows no Speak button and no "Say the machine..." line. It starts with "Find a machine" (or the group's
   "Machine ID"), the recent chips, Other work and the groups, as before.
2. Typing stays forgiving: spaces, dashes, case and leading zeros never matter ("vc10" finds VC-10, ADR 0353), and
   inside a group the number alone is enough.
3. Step 3 keeps its Speak button for describing the problem, and the close form keeps its own.
4. The code stays: the floor page has one switch (`SPEAK_WHOLE_REPORT` in `screens/v2/floor/Page.tsx`) that wires
   the Step 1 sheet; `readNote`, its tests and the `speak.report.*` words are kept. Turning it back needs Nimish's yes,
   a test on a real phone microphone at Cosmos, and the e2e pins (floor-voice.spec, floor-order-lists) put back.

## Effect

Operators and technicians name the machine by typing or tapping. Nothing on the server changes.
