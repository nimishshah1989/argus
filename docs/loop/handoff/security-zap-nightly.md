# Handoff: signed-in ZAP in the nightly readiness run, triage entries (21 Dec 2026)

- `tools/readiness/stack.sh` step 6 runs ZAP's active API scan, signed in as a head, against the local demo copy
  (`localhost:8080` falls to `DEFAULT_TENANT_SLUG=demo`). Sign-out and password routes are left out. The token goes in
  through ZAP's `ZAP_AUTH_HEADER_VALUE`, and `scanner.maxScanDurationInMins=25` caps the scan. Writes `zap-auth.json`
  and `zap-auth.html` to the stack artifact.
- `webScan()` scores the worse of the signed-out baseline and the signed-in scan. When one is missing, it caps at amber.
- `tools/readiness/accepted.json`: 63 triaged false positives. Sonar S2871 (`sort()` on strings) is accepted file by
  file, not repo-wide, so a new number sort still shows. Entries for things already fixed, and for test or tool paths
  the score never counts, were left out.
- Unverified: the CI run of step 6 itself. Locally, the same scan found 0 high and 0 medium (21 Dec). Check
  `zap-auth.log` in the first nightly artifact.
- Still open in Sonar and not triaged here: terraform S6329/S6304 and S4790.
