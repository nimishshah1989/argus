Real customer files (Cosmos exports, Bhaven's live configuration and source) left the repository for private storage
(ADR 0241). `pnpm private-data:pull` fetches them into `.private-data/`; CI does it with a read-only role.
