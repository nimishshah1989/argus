# ADR 0232: Chat fills the screen on a desktop

- **Status:** accepted (Nimish, 21 Dec 2026, layout plan approved on the decision card; mockup after-chat-desktop.png)

## Context

Nimish (21 Dec): chat needs a desktop view as well as a phone view. On a laptop the chat list and the open chat were
short boxes (the messages capped at 520 px) with an empty third column beside a one-to-one chat.

## Decision

1. From 1024 px the chat list and the open chat run from under the menu to the bottom of the screen; the list and the
   messages scroll inside their own panes and the box to write in stays at the foot of the chat.
2. The third column (a room's people) appears only when there is something in it; a one-to-one chat gets the width.
3. Below 1024 px one pane shows at a time, as on a phone (the switch moved from 1100 px to 1024 px so it matches the
   rest of the app).

## Consequences

- CSS only (`screens/v2/chat/chat.css`); the markup and the phone view are unchanged.
