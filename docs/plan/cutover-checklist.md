# Cutover checklist: Cosmos moves from Bhavin's tool to Argus

_14 Dec 2026. Commands are in `infra/STAGING.md` part 4. Every load is run by Nimish from his Mac; the export files
stay outside the repo._

## Before the day

- [ ] The weekly database dump ran green this week, and one dump was restored once (the S3 restore drill is still
      not done).
- [ ] Deletion protection is off until `terraform apply` runs: run it. Decide on the second zone (PR 917).
- [ ] The address people will use. The present one is a temporary `sslip.io` name, not a production address.
- [ ] Leftovers removed from the plant: the two open test tickets (BD-0170, BD-91287) and the failed, undone and
      stuck import batches. Deleting is Nimish's call; list first, delete second.
- [ ] Every maintenance and production person has a login and has signed in once. People created by an import are
      placeholders until then.
- [ ] The PM plan is loaded by the PM importer (435 dates on 129 machines).
- [ ] The floor knows the day and the hour. One person on the floor is named as the first call for problems.
- [ ] The demo company is not on this database. It lives in its own.

## On the day, in this order

1. [ ] The floor closes what can be closed in his app, and every ticket still open there is listed. Do not re-raise
       them yet: step 6 shows which ones the pull loaded. Re-raise by hand only those it did not.
2. [ ] Then Bhavin makes his phone app read-only, or the floor is told to stop using it at an agreed minute.
3. [ ] Take his final Excel export and his final ticket file (`/api/export`).
4. [ ] Snapshot the database.
5. [ ] `cutover:import` dry run. Read the report. Then `--apply`. It must end with
       `APPLIED: a second run would add nothing.`
6. [ ] Snapshot again (`uptimo-before-phone-pull`). Undo the workbook's phone batch, then
       `import:bhavin <ticket file> --keep-held`. Read `changedSinceLoad` and `heldElsewhere`; settle each by hand.
7. [ ] Reconcile against his tool, month by month for 2026: number of breakdowns, total downtime minutes, and the
       five worst machines. Any difference is explained in writing before the floor starts.
8. [ ] One real round trip: raise a breakdown from a phone, start it, close it, see it on the board and in the
       figures.

## After

- [ ] His app stays read-only for two weeks as the fallback. Nobody enters data in it.
- [ ] Each morning for the first week: yesterday's ticket count in Argus against the floor's own count.
- [ ] Way back, if it goes wrong on day one: restore the snapshot from step 4 and reopen his app. After the floor
      has entered real tickets in Argus, a restore loses them, so the way back closes at the end of day one.

## Known gaps on the day

- A phone ticket loaded from the workbook alone has one report and no follow-up minutes. Step 6 fixes both.
- Typed log rows (1,283 in the 14 Dec export) carry no response or repair minutes in his workbook. Argus cannot
  invent them.
- Spare costs are zero in his export (292 rows name a spare). Spend figures start from cutover.
