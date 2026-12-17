# 0185 — The emergency button

Date: 16 Dec 2026 · Thread "Build the emergency red button". Bhavin's idea, which Nimish endorsed and asked for on 16 Dec
("let's just build the red button; and tell me how it will function"). The wireframe is `design/wireframes/S73-emergency.html`.

## Decision

1. **Hold, then alert, then say what it is.** A red SOS button sits on every floor screen and on the machine page.
   Tapping it opens a big circle that must be held for three seconds. Letting go early sends nothing. The alert goes
   out the moment the hold completes, with the kind `unknown`. Fire, medical, gas leak or other is picked afterwards,
   and picking is optional. Bhavin's first idea put the menu before the alert, but a person who is panicking or hurt
   would lose seconds there, and the kind changes nobody in the chain.
2. **Everyone in the chain at once.** There is no step-by-step ladder for the first alert: a delay costs more than a
   duplicate. Round 1 goes to:
   - everyone on site: every person (not the board login) who used the app in the last 10 hours. Nimish, 16 Dec
     05:23Z: "it should actually be a red button which beeps on everyone's phone in case of fire alert etc. and
     supervisors phone and all". The kind is picked after the alert, so a medical call reaches everyone too; a plant
     that wants only the chain switches `everyone` off;
   - the safety officer(s) named in settings;
   - the plant head;
   - the supervisor on shift (the L2 roster line for the running shift, or every supervisor who used the app in the
     last 10 hours when the roster is empty);
   - the cell's own supervisor (a supervisor login of that cell);
   - the people of that cell who used the app in the last 10 hours.

   Every wall board turns red within one 5-second refresh. An open app plays a loud repeating alarm tone and
   vibrates (where the phone allows) until the person taps "I'm going" or the emergency is closed. Each part of the chain can be switched off in settings.

3. **Rounds until someone answers.** If nobody taps "I'm going" within `waitSeconds` (default 60), round 2 adds the
   backup list (by default every supervisor, head and admin, plus anyone named) and tells everyone again. Rounds repeat
   every `repeatSeconds` (default 60) up to `maxRounds` (default 10), then stop. The first "I'm going" stops further
   rounds. Every answer is recorded, not only the first.
4. **Closing.** A supervisor, head, plant head, admin or a named safety officer closes it with an outcome (`all_clear`,
   `handled`, `false_alarm`), whether anyone was hurt, and a note. The person who pressed may mark it `mistake` in the
   first 15 seconds; that closes it at once and the record stays.
5. **One record per emergency.** A new table, `emergency`, holds the whole record. Its timeline is a JSON list of ids
   and times, never a name. It is not a ticket: a ticket has a machine stop, an SLA, a crew and the ticket roles, and
   the board login must read it. A second press for the same cell or machine within two minutes joins the open
   emergency ("pressed again") instead of raising a new one. A retried request with the same phone key returns the
   same emergency.
6. **Settings without a table.** The chain is the `setting` row `emergency.chain`. Readiness lists who in the chain has
   no phone push, so the plant can fix those phones before it needs them.
7. **Push, said plainly.** The alert is the existing `notify` path (`emergency.raised`, push channel). The phone's
   service worker keeps it on screen until it is tapped and vibrates long. Any app page that is open shows a full-screen
   alert from the 5-second poll of `GET /api/v1/emergencies/active`.

## Limits we state, not hide

- A web push can be delayed or silenced. A phone on silent or Do Not Disturb, an Android phone deep in battery saving,
  or an iPhone without the app on its home screen may show the alert late, quietly, or not at all.
- A phone that is offline gets nothing until it reconnects. If the presser's own phone cannot reach the server, the
  screen says NOT SENT in red and tells them to shout and use the plant's fire alarm.
- "Nearby" means the people of that cell who are using the app. The app has no indoor location.
- The button does not replace the plant's fire alarm or its legal emergency procedure.

The follow-up that closes the delivery gap is an SMS plus automatic voice call through a provider (for example Exotel or
Twilio), sent to the same chain. It needs an account, and in India a DLT registration for SMS templates. It is not
built here.

## Capabilities

`emergency.raise` (every login, the board too), `emergency.respond` (every person's login), `emergency.close`
(supervisor, head, plant head, admin) and `emergency.settings` (plant head, admin), in the access map's new
`emergency` module.
