import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { HealthModule } from './health.module';
import { PrismaService } from '../prisma/prisma.service';
import { configureApp } from '../bootstrap';

describe('Health endpoints', () => {
  let app: INestApplication;
  let healthy = true;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [HealthModule] })
      .useMocker((token) => (token === PrismaService ? { isHealthy: async () => healthy } : undefined))
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app, { WEB_ORIGIN: 'http://localhost:3000', NODE_ENV: 'test' });
    await app.init();
  });

  afterAll(async () => app.close());

  it('reports liveness', async () => {
    await request(app.getHttpServer()).get('/health/live').expect(200, { status: 'ok' });
  });

  it('reports readiness based on the database', async () => {
    healthy = true;
    await request(app.getHttpServer()).get('/health/ready').expect(200);
    healthy = false;
    const res = await request(app.getHttpServer()).get('/health/ready').expect(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('returns the error envelope for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('sets security headers', async () => {
    const res = await request(app.getHttpServer()).get('/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
