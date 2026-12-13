Operations: the weekly database backup works again. It reads every table through a new read-only role, and it refuses to run if a table would come out empty (migration 0016, ADR 0079).
