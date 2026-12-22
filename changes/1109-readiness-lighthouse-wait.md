Readiness: the nightly page-speed check waits until its browser is ready instead of a fixed 3 seconds, which had made it skip every page on 22 Dec, and one more string sort of dates is triaged.
A date the database cannot hold (for example a time-zone offset beyond 16 hours) in a request now gets a 422 answer instead of a server error.
