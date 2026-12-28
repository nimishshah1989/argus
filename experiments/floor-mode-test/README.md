# Floor Mode test app (experiment, not product code)

Throwaway test build of "Uptimo Floor" for one phone test. Not part of Uptimo, not built by CI,
not for merge. If Floor Mode goes ahead, it gets planned and built through the normal loop.

- `uptimo-floor-test-0.3.apk`: the test app. `...-iphone-beacon.apk`: test-only variant that accepts an iPhone iBeacon.
- `canteen/canteen-code.html`: the entry / break / exit code screen (test secret by default).
- Build: `./gradlew testStandardDebugUnitTest assembleStandardDebug` (needs `local.properties` with `sdk.dir`).
