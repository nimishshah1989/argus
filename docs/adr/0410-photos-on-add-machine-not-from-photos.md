# 0410 — Photos on Add machine, not a machine made from photos

Date: 30 Dec 2026 · Thread "Add machines from photos". Supersedes the screen in ADR 0380 (S91); ADRs 0381–0384
(plate reading and the lookup on the server) are left in place but nothing in the app calls them.

## Context

ADR 0380 built a separate "Add from photos" screen: photograph the machine and its nameplate, have the plate read by
AI, look the model up online, tick the values. Nimish, 30 Dec 13:31Z (project chat, message
cmsg_0112h64ymeRGVAFbRAe8d3av7izakJ5tmaE2XRBpGHasYL): "we don't need like an add from photos machine. When we are
adding a machine ... in the page that adds the machine, we can upload a picture of the machine and also upload the
picture of the nameplate if someone wants to do it. It's not compulsory. So it's not like the whole machine gets
profiled from the photo itself. That's not the flow we want. And get it live across all the three."

## Decision

1. The normal Add machine form (every kind) gets a "Photos (if you have them)" box under its fields: a machine photo
   and a nameplate photo, each optional, with a preview, Change and Remove. A phone offers its camera or its gallery.
2. Saving adds the machine first, then puts each picked photo in the machine's documents (the existing machine files,
   ADR 0222), named after the machine: "VMC-01 machine photo", "VMC-01 nameplate". A photo is shrunk to a 2,000 px
   long side as a JPEG before it goes up.
3. Nothing reads the photos and nothing is filled in from them. No AI, no consent, no Amazon limit is involved, so the
   photos work on every company the day this ships.
4. A photo that fails to upload never undoes the machine and never adds it twice: the form stays open, says the
   machine was added, and its Save sends only the photo left ("Send the photo again"), or "Close without the photo".
5. The "Add from photos" entry, its screen (S91, `/settings/machines?photos=…`) and its gallery view are removed. That
   is Nimish's written yes for the scope cut (screen rule of 20 Nov).

## Effect

Add machine: one more optional box; nothing else on the form changes. S91 is gone from the app. The server's plate
reading and lookup routes (ADR 0380–0384) stay, unused, until a cleanup PR removes them.
