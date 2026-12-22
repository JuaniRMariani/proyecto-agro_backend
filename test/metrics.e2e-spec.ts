import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type {
  AccountsPage,
  MetricsSummary,
} from '../src/modules/metrics/metrics.types';
import { WebEvent } from '../src/modules/metrics/web-event.entity';
import {
  bearer,
  createTestApp,
  registerUser,
  type TestUser,
} from './helpers/app';

const CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36';
const PHONE =
  'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36';

describe('Metrics (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let admin: TestUser;

  const send = (event: object, userAgent = CHROME) =>
    request(app.getHttpServer())
      .post('/api/metrics/events')
      .set('User-Agent', userAgent)
      .send(event);
  const summary = (user: TestUser, days = 7) =>
    request(app.getHttpServer())
      .get(`/api/metrics/summary?days=${days}`)
      .set(bearer(user));

  const accounts = (user: TestUser, query: object = {}) =>
    request(app.getHttpServer())
      .get('/api/metrics/accounts')
      .query(query)
      .set(bearer(user));

  /** Registering alone leaves no session on record. */
  const openSession = (user: TestUser) =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-Client', 'android')
      .send({ email: user.email, password: user.password })
      .expect(201);

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    admin = await registerUser(app);
    await dataSource.query(`UPDATE "user" SET "isAdmin" = true WHERE id = $1`, [
      admin.id,
    ]);
  });
  beforeEach(async () => {
    await dataSource.manager.clear(WebEvent);
  });
  afterAll(async () => {
    await app.close();
  });

  it('is closed to anonymous and regular users', async () => {
    await request(app.getHttpServer()).get('/api/metrics/summary').expect(401);
    const user = await registerUser(app);
    await summary(user).expect(403);
    await request(app.getHttpServer()).get('/api/metrics/accounts').expect(401);
    await accounts(user).expect(403);
  });

  it('tells the web who is an admin, and says nothing to the rest', async () => {
    const me = (user: TestUser) =>
      request(app.getHttpServer()).get('/api/user/me').set(bearer(user));
    expect((await me(admin).expect(200)).body.data.isAdmin).toBe(true);
    const user = await registerUser(app);
    expect((await me(user).expect(200)).body.data).not.toHaveProperty(
      'isAdmin',
    );
  });

  it('lets everyone in while AddMetrics has not run', async () => {
    const user = await registerUser(app);
    await dataSource.query(`ALTER TABLE "user" RENAME "isAdmin" TO "gone"`);
    await dataSource.query(`ALTER TABLE "web_events" RENAME TO "gone_events"`);
    try {
      await openSession(user);
      await openSession(await registerUser(app));
      const me = await request(app.getHttpServer())
        .get('/api/user/me')
        .set(bearer(user))
        .expect(200);
      expect(me.body.data).not.toHaveProperty('isAdmin');
      await summary(admin).expect(403);
    } finally {
      await dataSource.query(`ALTER TABLE "user" RENAME "gone" TO "isAdmin"`);
      await dataSource.query(
        `ALTER TABLE "gone_events" RENAME TO "web_events"`,
      );
    }
    await summary(admin).expect(200);
  });

  it('counts people, views, clicks and the contact form', async () => {
    await openSession(admin);
    await send({
      name: 'page_view',
      path: '/',
      source: 'instagram.com',
    }).expect(204);
    await send({ name: 'page_view', path: '/register' }).expect(204);
    await send({ name: 'page_view', path: '/' }, PHONE).expect(204);
    await send({ name: 'click', path: '/', label: 'hero_register' }).expect(
      204,
    );
    await send({ name: 'contact_start', path: '/' }).expect(204);
    await send({ name: 'contact_sent', path: '/' }).expect(204);

    const data = (await summary(admin).expect(200)).body.data as MetricsSummary;
    expect(data.web.current).toEqual({
      visits: 2,
      pageViews: 3,
      clicks: 1,
      registerVisits: 1,
      contactStarted: 1,
      contactSent: 1,
    });
    expect(data.daily).toHaveLength(7);
    expect(data.daily[6]).toMatchObject({ visits: 2, pageViews: 3 });
    expect(data.daily[6].signups).toBeGreaterThan(0);
    expect(data.pages[0]).toEqual({ key: '/', count: 2 });
    expect(data.sources).toEqual([{ key: 'instagram.com', count: 1 }]);
    expect(data.clicks).toEqual([{ key: 'hero_register', count: 1 }]);
    expect(data.accounts.total).toBeGreaterThan(0);
    expect(data.accounts.activeLast7Days).toBeGreaterThan(0);
  });

  it('lists accounts newest first and searches them literally', async () => {
    const user = await registerUser(app, { email: 'ana_perez@example.com' });
    await registerUser(app, { email: 'anaxperez@example.com' });
    await openSession(user);

    const response = await accounts(admin).expect(200);
    const all = response.body.data as AccountsPage;
    expect(all.items[0].email).toBe('anaxperez@example.com');
    expect(all.total).toBeGreaterThanOrEqual(3);
    expect(response.text).not.toMatch(/password|googleSub|tokenVersion/);

    const found = (await accounts(admin, { search: ' ANA_perez ' }).expect(200))
      .body.data as AccountsPage;
    expect(found.total).toBe(1);
    expect(found.items[0]).toMatchObject({
      id: user.id,
      email: user.email,
      fullName: 'E2E User',
      cows: 0,
      analyses: 0,
      isAdmin: false,
    });
    expect(found.items[0].lastSeenAt).not.toBeNull();

    const beyond = (await accounts(admin, { page: 999 }).expect(200)).body
      .data as AccountsPage;
    expect(beyond.items).toEqual([]);
    await accounts(admin, { page: 0 }).expect(400);
  });

  it('compares with the same stretch of the previous period', async () => {
    await send({ name: 'page_view', path: '/' }).expect(204);
    await dataSource.query(
      `UPDATE "web_events" SET "createdAt" = now() - interval '7 days 1 minute'`,
    );
    const { web } = (await summary(admin).expect(200)).body
      .data as MetricsSummary;
    expect(web.current.visits).toBe(0);
    expect(web.previous.visits).toBe(1);
  });

  it('stores neither the IP nor the browser, and skips bots', async () => {
    await send({ name: 'page_view', path: '/' }).expect(204);
    await send({ name: 'page_view', path: '/' }, 'Googlebot/2.1').expect(204);
    const events = await dataSource.manager.find(WebEvent);
    expect(events).toHaveLength(1);
    const stored = JSON.stringify(events[0]);
    expect(stored).not.toContain('127.0.0.1');
    expect(stored).not.toContain('Chrome');
  });

  it('rejects unknown events, free text and odd periods', async () => {
    await send({ name: 'whatever', path: '/' }).expect(400);
    await send({ name: 'page_view', path: '/?email=a@b.com' }).expect(400);
    await send({ name: 'click', path: '/', label: 'Free text' }).expect(400);
    await summary(admin, 5).expect(400);
  });
});
