# Chat: coverage (S71, ADR 0126)

No v1 page: chat is new in Argus. The source compared is Bhavin's Cosmos Chat v0.2 (summary of 15 Dec 2026 and its
source, `public/app.js`). v2: `screens/v2/chat/`, live at `/chat`, on the conversation routes of PR 974.

| Item (Cosmos Chat v0.2)                                 | Source               | v2      | Where in v2                                                                                       |
| ------------------------------------------------------- | -------------------- | ------- | ------------------------------------------------------------------------------------------------- |
| Chat list with unread counts                            | summary §3, `app.js` | same    | Left card: one row per chat, teal count, newest first; filter chips All / Unread / Rooms / People |
| Group chat (rooms), only admins create                  | summary §4           | same    | "New room" for holders of `conversation.manage`; the maker is the room's admin                    |
| One-to-one with anyone in the company                   | summary §4           | same    | "New chat": choose a person; one chat per pair                                                    |
| New members see messages only from the day they join    | summary §4           | better  | From the moment they join, not the day                                                            |
| Ticks: sent, delivered, read (blue)                     | summary §3           | partial | Sent and read ("Read by 2 of 3", "Read by all"); delivered waits for the live stream (ADR 0126)   |
| Laptop layout: list, conversation, info panel           | summary §3           | same    | Three cards in the page shell; below 1100 px one pane at a time with "All chats" to go back       |
| Room info with members and files                        | summary §3           | partial | Members, their admin pill, add and remove; files come with attachments                            |
| Announcement-only room                                  | summary §3           | MISSING | Next step: needs one `thread` column Nimish said yes: 2026-12-15                                  |
| Photos with viewer, files (PDF, Office), 5 MB           | summary §3           | MISSING | Next step: attachments in the `files` module (ADR 0125) Nimish said yes: 2026-12-15               |
| Edit with "edited" stamp                                | roadmap              | same    | Own message, 15 minutes, "edited" in the meta line                                                |
| @name mentions                                          | roadmap              | same    | Type "@Name"; the name is marked; only the chat's members count                                   |
| Mute                                                    | roadmap              | same    | "Mute" on the open chat; "Muted" on its row                                                       |
| Withdraw a message                                      | not in Cosmos Chat   | better  | Author for 15 minutes, admin any time; audited                                                    |
| Typing and online status, forwarding, multi-photo, push | roadmap              | MISSING | Later steps, listed in ADR 0126 Nimish said yes: 2026-12-15                                       |
