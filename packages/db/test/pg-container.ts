import { PostgreSqlContainer } from '@testcontainers/postgresql';

/**
 * The test Postgres: pgvector's image with the `vector` extension already in the test database and in template1, as
 * on RDS where an administrator installs it. Migration 0086 only asks for it (IF NOT EXISTS), so the non-superuser
 * owner these tests migrate as never needs the right to create it (ADR 0166).
 */
const VECTOR_FIRST = `CREATE EXTENSION IF NOT EXISTS vector;
\\c template1
CREATE EXTENSION IF NOT EXISTS vector;
`;

export function pgvectorContainer(): PostgreSqlContainer {
  return new PostgreSqlContainer('pgvector/pgvector:pg16').withCopyContentToContainer([
    { content: VECTOR_FIRST, target: '/docker-entrypoint-initdb.d/00-vector.sql' },
  ]);
}
