Readiness: the nightly score works again after the history scrub. The known false-positive secret findings carry new commit ids, and SonarQube's admin password meets its new password rules.
The nightly API fuzz now follows the fuzz recipe (docs/TESTING.md section 11): real request bodies, seeded ids, and a pass mark of no failing operation plus at least 80% of operations answering 2xx.
