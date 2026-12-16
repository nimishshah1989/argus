# 0164 — Voice in the chat box

Date: 15 Dec 2026 · Thread "Make chat the floor's ticket tool". Follows ADRs 0146 (speak language), 0163. Nimish asked on 15 Dec (16:31Z) for chat to work in vernacular languages, with voice. Number from this thread's block 0160–0164.

## Decision

1. The chat box gets the same "Speak" button and sheet as the floor report (`SpeakToFill`): Gujarati, Hindi or English, the person's own or the plant's language first, read on the server when the plant has a speech service, otherwise by the phone.
2. **The person's own words go into the box**, not the English the sheet also makes, so the chat reads as it was said. Words already typed stay; the spoken words are added after them. Nothing is sent until the person taps Send.
3. What was approved is recorded as for the report's problem box (field `problem`), since a floor chat message is most often a problem; no new speech field, route or table.
4. Not while editing an old message.

## Not done here

- Showing the English under a vernacular message for readers in another language.
