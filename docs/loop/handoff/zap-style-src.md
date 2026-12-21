# Handoff: ZAP 10055-6, style-src 'unsafe-inline' (21 Dec 2026)

- The live demo's only open ZAP medium is CSP `style-src 'unsafe-inline'`. form-action, base-uri and frame-ancestors are
  already set (PR 1057).
- It is accepted in `tools/readiness/accepted.json` (tool `zap`, rule `10055-6`). `webScan()` now reads accepted.json
  and reports accepted alerts in its detail. Test: `tools/readiness/web-scan-accepted.test.ts`.
- What needs inline styles: only react-style-singleton (the radix Dialog scroll lock behind the bottom sheet). Checked
  by searching the app, echarts, zrender, radix and react-remove-scroll for `<style>` creation and
  `setAttribute('style')`. React's `style={{}}` goes through the CSSOM, which CSP allows.
- Full fix, if Nimish wants it: Caddy issues a per-request nonce (`{http.request.uuid}` in the header and
  `templates` on index.html), and the app calls get-nonce `setNonce()` at start. The meta CSP in index.html must
  change for dev and gallery, and the offline copy of index.html must be checked. Not built.
- ZAP 40018 "SQL Injection" HIGH on PUT /api/v1/settings/lists/maint_code/{id} (aliases[0]) is a false positive,
  traced by hand: `updateRow` builds `SET` from `columnsOf` (the resource's fixed columns map) plus fixed `derive`
  keys, the table is the resource's own, and values are bound as `$n`. Accepted only under `/api/v1/settings/lists/`.
  ZAP accepts now match the URL path of every place an alert was found, so an accept scoped to one route never hides
  the same rule elsewhere. Test: `tools/readiness/web-scan-paths.test.ts`.
