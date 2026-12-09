import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp, registerUser, type TestUser } from './helpers/app';

const ANDROID = { 'X-Client': 'android' };

describe('Android refresh tokens (e2e)', () => {
  let app: NestExpressApplication;
  let user: TestUser;

  const http = () => request(app.getHttpServer());
  const login = async (): Promise<{
    accessToken: string;
    refreshToken: string;
  }> =>
    (
      await http()
        .post('/api/auth/login')
        .set(ANDROID)
        .send({ email: user.email, password: user.password })
        .expect(201)
    ).body.data as { accessToken: string; refreshToken: string };
  const refresh = (token: unknown) =>
    http().post('/api/auth/refresh').set(ANDROID).send({ refreshToken: token });

  beforeAll(async () => {
    app = await createTestApp();
    user = await registerUser(app);
  });
  afterAll(async () => {
    await app.close();
  });

  it('keeps the legacy login body and sets no cookies without X-Client', async () => {
    const response = await http()
      .post('/api/auth/login')
      .send({ email: user.email, password: user.password })
      .expect(201);
    expect(response.body.data.refreshToken).toBeUndefined();
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('returns a refreshToken for X-Client: android on login and register, no cookies', async () => {
    const response = await http()
      .post('/api/auth/login')
      .set(ANDROID)
      .send({ email: user.email, password: user.password })
      .expect(201);
    expect(response.body.data.refreshToken).toEqual(expect.any(String));
    expect(response.body.data.accessToken).toEqual(expect.any(String));
    expect(response.headers['set-cookie']).toBeUndefined();

    const email = `mobile-${Date.now()}@example.com`;
    const password = ['fake', 'Mobile', Date.now()].join('-');
    const registered = await http()
      .post('/api/auth/register')
      .set(ANDROID)
      .send({
        email,
        fullName: 'Mobile',
        password,
        passwordConfirmation: password,
      })
      .expect(201);
    expect(registered.body.data.refreshToken).toEqual(expect.any(String));
  });

  it('stores a 60-day, hashed token', async () => {
    const { refreshToken } = await login();
    const rows = await app.get(DataSource).query(
      `SELECT "client", "tokenHash", (EXTRACT(EPOCH FROM ("expiresAt" - "createdAt")) / 86400) AS days
       FROM "refresh_tokens" WHERE "userId" = $1 ORDER BY "createdAt" DESC LIMIT 1`,
      [user.id],
    );
    expect(rows[0].client).toBe('android');
    expect(rows[0].tokenHash).not.toBe(refreshToken);
    expect(Math.round(Number(rows[0].days))).toBe(60);
  });

  it('rotates in body mode without needing X-Requested-With', async () => {
    const first = await login();
    const response = await refresh(first.refreshToken).expect(200);
    const { accessToken, refreshToken } = response.body.data;
    expect(refreshToken).not.toBe(first.refreshToken);
    expect(response.headers['set-cookie']).toBeUndefined();
    await http()
      .get('/api/user/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
  });

  it('applies the 30s single-use grace and then revokes the family on reuse', async () => {
    const first = await login();
    const second = (await refresh(first.refreshToken).expect(200)).body.data;
    // Second replay inside the window: sibling session.
    const sibling = (await refresh(first.refreshToken).expect(200)).body.data;
    expect(sibling.refreshToken).not.toBe(second.refreshToken);
    // Grace is single-use: next replay is theft and kills the family.
    await refresh(first.refreshToken).expect(401);
    await refresh(second.refreshToken).expect(401);
    await refresh(sibling.refreshToken).expect(401);
  });

  it('treats reuse after the grace window as theft', async () => {
    const first = await login();
    const second = (await refresh(first.refreshToken).expect(200)).body.data;
    await app
      .get(DataSource)
      .query(
        `UPDATE "refresh_tokens" SET "revokedAt" = now() - interval '60 seconds' WHERE "userId" = $1 AND "revokedAt" IS NOT NULL`,
        [user.id],
      );
    await refresh(first.refreshToken).expect(401);
    await refresh(second.refreshToken).expect(401);
  });

  it('rejects missing, unknown, malformed and wrong-mode tokens with 401/400', async () => {
    await http().post('/api/auth/refresh').set(ANDROID).send({}).expect(401);
    await refresh('fake-unknown-token').expect(401);
    await refresh(12345).expect(400);
    // A web (cookie) token is not accepted in body mode.
    const webCookies = (
      await http()
        .post('/api/auth/login')
        .set('X-Client', 'web')
        .send({ email: user.email, password: user.password })
        .expect(201)
    ).headers['set-cookie'] as unknown as string[];
    const webToken = webCookies
      .find((c) => c.startsWith('odc_rt='))!
      .split(';')[0]
      .slice('odc_rt='.length);
    await refresh(webToken).expect(401);
  });

  it('rejects expired tokens', async () => {
    const { refreshToken } = await login();
    await app
      .get(DataSource)
      .query(
        `UPDATE "refresh_tokens" SET "expiresAt" = now() - interval '1 second' WHERE "userId" = $1 AND "revokedAt" IS NULL`,
        [user.id],
      );
    await refresh(refreshToken).expect(401);
  });

  it('logs out with only the refresh token (expired access token) and revokes the family', async () => {
    const { refreshToken } = await login();
    await http()
      .post('/api/auth/logout')
      .set(ANDROID)
      .set('Authorization', 'Bearer expired-or-garbage')
      .send({ refreshToken })
      .expect(201);
    await refresh(refreshToken).expect(401);
    await http().post('/api/auth/logout').set(ANDROID).send({}).expect(401);
  });

  it('logout with a valid Bearer still bumps tokenVersion and revokes all families', async () => {
    const a = await login();
    const b = await login();
    await http()
      .post('/api/auth/logout')
      .set(ANDROID)
      .set('Authorization', `Bearer ${a.accessToken}`)
      .expect(201);
    await refresh(a.refreshToken).expect(401);
    await refresh(b.refreshToken).expect(401);
    await http()
      .get('/api/user/me')
      .set('Authorization', `Bearer ${b.accessToken}`)
      .expect(401);
  });

  it('revokes every refresh family when the password changes', async () => {
    const other = await registerUser(app);
    const loginOther = async () =>
      (
        await http()
          .post('/api/auth/login')
          .set(ANDROID)
          .send({ email: other.email, password: other.password })
          .expect(201)
      ).body.data as { accessToken: string; refreshToken: string };
    const a = await loginOther();
    const b = await loginOther();
    const newPassword = ['fake', 'Changed', Date.now()].join('-');
    await http()
      .put('/api/user')
      .set('Authorization', `Bearer ${a.accessToken}`)
      .send({ password: newPassword, passwordConfirmation: newPassword })
      .expect(200);
    const rows = await app
      .get(DataSource)
      .query(
        `SELECT count(*)::int AS live FROM "refresh_tokens" WHERE "userId" = $1 AND "revokedAt" IS NULL`,
        [other.id],
      );
    expect(rows[0].live).toBe(0);
    await refresh(a.refreshToken).expect(401);
    await refresh(b.refreshToken).expect(401);
  });

  it('deletes refresh tokens with the account', async () => {
    const doomed = await registerUser(app);
    await http()
      .post('/api/auth/login')
      .set(ANDROID)
      .send({ email: doomed.email, password: doomed.password })
      .expect(201);
    await http()
      .delete('/api/user/me')
      .set('Authorization', `Bearer ${doomed.accessToken}`)
      .expect(204);
    const rows = await app
      .get(DataSource)
      .query(
        `SELECT count(*)::int AS n FROM "refresh_tokens" WHERE "userId" = $1`,
        [doomed.id],
      );
    expect(rows[0].n).toBe(0);
  });
});
