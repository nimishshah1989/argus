# Plan seed: alarm rows with no steps label (2 Jan 2027)

Cosmos Troubleshooting manual (counts only): 53 of 141 alarm rows get no steps; 46 of them have no "Troubleshooting:"
label, and on 36 of those the page has no steps label in either language: the numbered lines after the cause are the
steps. Test `packages/shared/src/manual-text-unlabelled.test.ts` (made-up rows): numbered lines that start with an
action word become steps; a numbered list of causes stays the cause; labelled rows are unchanged.
Build: `bodyOf` in packages/shared/src/manual-text.ts.
