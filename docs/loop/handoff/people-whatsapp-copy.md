# Handoff: WhatsApp button with no number copies the message (30 Dec)

- Done: `CopyPanel` in `settings-people/whatsapp-button.tsx` (portal to body, Copy message / Close / Add it); no window opened when there is no usable number. Same password rules, Replace question and new-login step.
- Seed: plan/people-whatsapp-copy-seed (scope doc).
- Unverified: e2e and gallery (CI only).
- Checked locally: has-login/no-number asks Replace then shows the panel; no-login/no-number proposes a user ID then shows the panel; copied text matches; no window opens.
