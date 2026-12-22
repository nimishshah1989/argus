import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { calendarDay } from '../packages/shared/src/index.js';
import { appRoutes, jsonSchema, openApiDocument, openApiPath } from './openapi.js';

type Op = {
  operationId: string;
  parameters?: { name: string; in: string; required: boolean; schema: Record<string, unknown> }[];
  requestBody?: { required: boolean; content: Record<string, { schema: Record<string, unknown> }> };
  responses: Record<string, unknown>;
  security?: unknown[];
};
type Doc = { paths: Record<string, Record<string, Op>> };

describe('openapi', () => {
  it('writes Fastify params the OpenAPI way, in order', () => {
    expect(openApiPath('/api/v1/lists/:list/:code')).toEqual({
      path: '/api/v1/lists/{list}/{code}',
      params: ['list', 'code'],
    });
  });

  it('says what JSON Schema cannot: a real day is a date, a nullable enum takes null', () => {
    const json = jsonSchema(
      z.object({ on: calendarDay, level: z.enum(['A', 'B']).nullable() }).strict(),
    ) as { properties: Record<string, Record<string, unknown>>; additionalProperties: boolean };
    expect(json.properties.on).toEqual({ type: 'string', format: 'date' });
    expect(json.properties.level?.enum).toEqual(['A', 'B', null]);
    expect(json.additionalProperties).toBe(false);
  });

  it('lets other keys through a plain object, as zod drops them', () => {
    expect(jsonSchema(z.object({ a: z.string() }))).not.toHaveProperty(
      'additionalProperties',
      false,
    );
  });

  it('describes a route from its contract', () => {
    const doc = openApiDocument([
      {
        method: 'POST',
        url: '/api/v1/things/:id/do',
        contract: { body: z.object({ why: z.string() }).strict(), idempotent: true },
      },
      { method: 'POST', url: '/api/v1/things/:id/poke', contract: { body: z.object({}).strict() } },
      { method: 'PUT', url: '/api/v1/things/:id/photo', contract: { upload: ['image/png'] } },
      {
        method: 'GET',
        url: '/api/v1/things',
        contract: { query: z.object({ q: z.string().optional() }) },
      },
      { method: 'HEAD', url: '/api/v1/things' },
    ]) as Doc;
    const run = doc.paths['/api/v1/things/{id}/do']!.post!;
    expect(run.operationId).toBe('POST /api/v1/things/:id/do');
    expect(run.requestBody?.required).toBe(true);
    expect(run.parameters?.map((p) => `${p.in}:${p.name}:${p.required}`)).toEqual([
      'path:id:true',
      'header:Idempotency-Key:true',
    ]);
    expect(doc.paths['/api/v1/things/{id}/poke']!.post!.requestBody?.required).toBe(false);
    expect(Object.keys(doc.paths['/api/v1/things/{id}/photo']!.put!.requestBody!.content)).toEqual([
      'image/png',
    ]);
    const list = doc.paths['/api/v1/things']!;
    expect(Object.keys(list)).toEqual(['get']);
    expect(list.get!.parameters).toEqual([
      { name: 'q', in: 'query', required: false, schema: { type: 'string' } },
    ]);
  });

  it('describes every route of the real app, with the bodies its handlers parse', async () => {
    const doc = openApiDocument(await appRoutes()) as Doc;
    const ops = Object.values(doc.paths).flatMap((byMethod) => Object.values(byMethod));
    expect(ops).toHaveLength(296);
    expect(new Set(ops.map((o) => o.operationId)).size).toBe(ops.length);
    const raise = doc.paths['/api/v1/tickets']!.post!;
    expect(raise.requestBody?.content['application/json']?.schema).toMatchObject({
      required: ['problem'],
    });
    expect(raise.parameters?.some((p) => p.name === 'Idempotency-Key')).toBe(true);
    expect(doc.paths['/api/v1/auth/login']!.post!.security).toEqual([]);
    expect(doc.paths['/api/v1/tickets/{id}']!.get!.responses).toHaveProperty('2XX');
  });
});
