import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './helpers/app';

describe('Health and CORS (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('answers the health check against the real database', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200);
  });

  it('allows the web headers in CORS preflight for allowlisted origins', async () => {
    const response = await request(app.getHttpServer())
      .options('/api/auth/login')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'x-client,x-requested-with')
      .expect(204);
    const allowed = String(response.headers['access-control-allow-headers']);
    expect(allowed.toLowerCase()).toContain('x-client');
    expect(allowed.toLowerCase()).toContain('x-requested-with');
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });
});
