# Handoff: Bhavin-style charts (OEM, Age, month heat)

Done: `screens/v2/oem/cause-bars.ts` (stacked horizontal bars, largest on top, saved causes applied live), `ageChart` in `screens/v2/age/adapter.ts` (mixed bars + line, second axis), `withHeat` in `ui/v2/domain/engine-table.tsx` (month columns tinted via `data-heat` + `elevate.css` `td:has()`). Strings in the `elevate` namespace (Gujarati blank, D7). Screenshots in /mnt/project-files/elevate/.

Not done: the annual report's months chart stays as labelled bars because view.test.ts and analytics-reports.spec.ts pin that layout (763 seed); a combo there needs a plan/ seed.

Data note: the OEM fixture shows one make and model spelled several ways (e.g. "ACE SJE 10LM" and "ACE SJE10 LM"), which splits its bar.
