import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from '../../test/app';

describe('Request ids (HTTP)', () => {
  let app: INestApplication;
  beforeAll(async () => ({ app } = await createTestApp()));
  afterAll(async () => app.close());

  it('mints a request id, reuses a well-formed incoming one, and puts it in error bodies', async () => {
    const minted = await request(app.getHttpServer()).get('/health/live').expect(200);
    expect(minted.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

    const reused = await request(app.getHttpServer()).get('/api/v1/vocabulary').set('X-Request-Id', 'edge-abc12345').expect(401);
    expect(reused.headers['x-request-id']).toBe('edge-abc12345');
    expect(reused.body.error).toMatchObject({ requestId: 'edge-abc12345' });

    const bad = await request(app.getHttpServer()).get('/health/live').set('X-Request-Id', 'bad id <script>');
    expect(bad.headers['x-request-id']).not.toBe('bad id <script>');
  });
});
