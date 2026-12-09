import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp, registerUser, type TestUser } from './helpers/app';

const XHR = { 'X-Requested-With': 'XMLHttpRequest' };

function setCookies(response: request.Response): string[] {
  const header = response.headers['set-cookie'] as unknown;
  return Array.isArray(header) ? (header as string[]) : [];
}

function cookieValue(cookies: string[], name: string): string {
  const entry = cookies.find((cookie) => cookie.startsWith(`${name}=`));
  if (!entry) throw new Error(`cookie ${name} not set`);
  return entry.split(';')[0].slice(name.length + 1);
}

function cookieHeader(cookies: string[]): string {
  return ['odc_at', 'odc_rt']
    .map((name) => `${name}=${cookieValue(cookies, name)}`)
    .join('; ');
}

describe('Web cookie session (e2e)', () => {
  let app: NestExpressApplication;
  let user: TestUser;

  const webLogin = () =>
    request(app.getHttpServer())
      .post('/api/auth/login')
      .set('X-Client', 'web')
      .send({ email: user.email, password: user.password });

  beforeAll(async () => {
    app = await createTestApp();
    user = await registerUser(app);
  });
  afterAll(async () => {
    await app.close();
  });

  it('keeps the plain login unchanged and cookie-free without X-Client', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: user.email, password: user.password })
      .expect(201);
    expect(setCookies(response)).toHaveLength(0);
    expect(response.body.data.accessToken).toEqual(expect.any(String));
    expect(response.body.data.user.email).toBe(user.email);
  });

  it('sets httpOnly session cookies with the contract attributes for X-Client: web', async () => {
    const response = await webLogin().expect(201);
    const cookies = setCookies(response);
    const access = cookies.find((c) => c.startsWith('odc_at='))!;
    const refresh = cookies.find((c) => c.startsWith('odc_rt='))!;

    expect(response.body.data.accessToken).toEqual(expect.any(String));
    expect(access).toContain('HttpOnly');
    expect(access).toContain('SameSite=Lax');
    expect(access).toContain('Path=/;');
    expect(access).toContain('Max-Age=3600');
    expect(refresh).toContain('HttpOnly');
    expect(refresh).toContain('SameSite=Lax');
    expect(refresh).toContain('Path=/api/auth');
    expect(refresh).toContain(`Max-Age=${30 * 24 * 60 * 60}`);
    // Not production: cookies must work over plain http.
    expect(access).not.toContain('Secure');
    expect(refresh).not.toContain('Secure');
  });

  it('authenticates with the cookie and requires X-Requested-With for writes', async () => {
    const cookies = setCookies(await webLogin().expect(201));
    const cookie = cookieHeader(cookies);

    await request(app.getHttpServer())
      .get('/api/user/me')
      .set('Cookie', cookie)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/cows')
      .set('Cookie', cookie)
      .send({ tagNumber: 'csrf-1' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/cows')
      .set('Cookie', cookie)
      .set(XHR)
      .send({ tagNumber: 'csrf-1' })
      .expect(201);
  });

  it('prefers the Bearer token and does not need the CSRF header with it', async () => {
    await request(app.getHttpServer())
      .post('/api/cows')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .set('Cookie', 'odc_at=garbage')
      .send({ tagNumber: 'bearer-1' })
      .expect(201);
  });

  it('rotates the refresh token and detects reuse by revoking the family', async () => {
    const first = setCookies(await webLogin().expect(201));
    const firstRefresh = cookieValue(first, 'odc_rt');

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', `odc_rt=${firstRefresh}`)
      .expect(403);

    const rotated = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', `odc_rt=${firstRefresh}`)
      .set(XHR)
      .expect(200);
    expect(rotated.body.success).toBe(true);
    expect(rotated.body.data).toEqual({ success: true });
    const second = setCookies(rotated);
    const secondRefresh = cookieValue(second, 'odc_rt');
    expect(secondRefresh).not.toBe(firstRefresh);

    // The fresh access cookie works.
    await request(app.getHttpServer())
      .get('/api/user/me')
      .set('Cookie', cookieHeader(second))
      .expect(200);

    // A second tab replaying the token right away is tolerated (grace
    // window): it gets a sibling pair in the same family, nobody is logged out.
    const sibling = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', `odc_rt=${firstRefresh}`)
      .set(XHR)
      .expect(200);
    const siblingRefresh = cookieValue(setCookies(sibling), 'odc_rt');
    expect(siblingRefresh).not.toBe(secondRefresh);
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', `odc_rt=${secondRefresh}`)
      .set(XHR)
      .expect(200);

    // Once the grace window has passed, replaying the spent token is theft.
    await app
      .get(DataSource)
      .query(
        `UPDATE "refresh_tokens" SET "revokedAt" = now() - interval '60 seconds' WHERE "revokedAt" IS NOT NULL`,
      );
    const replay = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', `odc_rt=${firstRefresh}`)
      .set(XHR)
      .expect(401);
    expect(setCookies(replay).join('|')).toContain('odc_rt=;');

    // ...and the whole family is revoked, siblings included.
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', `odc_rt=${siblingRefresh}`)
      .set(XHR)
      .expect(401);
  });

  it('grants the grace window only once per spent token', async () => {
    const first = cookieValue(
      setCookies(await webLogin().expect(201)),
      'odc_rt',
    );
    const refresh = (token: string) =>
      request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', `odc_rt=${token}`)
        .set(XHR);
    const second = cookieValue(
      setCookies(await refresh(first).expect(200)),
      'odc_rt',
    );
    await refresh(first).expect(200); // the single allowed sibling
    await refresh(first).expect(401); // second replay: theft
    await refresh(second).expect(401); // family revoked
  });

  it('gives no grace after logout even if the token was rotated seconds ago', async () => {
    const login = setCookies(await webLogin().expect(201));
    const first = cookieValue(login, 'odc_rt');
    const rotated = setCookies(
      await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .set('Cookie', `odc_rt=${first}`)
        .set(XHR)
        .expect(200),
    );
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', cookieHeader(rotated))
      .set(XHR)
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', `odc_rt=${first}`)
      .set(XHR)
      .expect(401);
  });

  it('rejects missing or unknown refresh tokens', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set(XHR)
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', 'odc_rt=fake-unknown-token')
      .set(XHR)
      .expect(401);
  });

  it('logout revokes the refresh token, bumps the session and clears both cookies', async () => {
    const cookies = setCookies(await webLogin().expect(201));
    const cookie = cookieHeader(cookies);

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', cookie)
      .expect(403);

    const logout = await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', cookie)
      .set(XHR)
      .expect(201);
    const cleared = setCookies(logout).join('|');
    expect(cleared).toContain('odc_at=;');
    expect(cleared).toContain('odc_rt=;');

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', cookie)
      .set(XHR)
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/user/me')
      .set('Cookie', cookie)
      .expect(401);
  });

  it('logs out with only the odc_rt cookie (access cookie missing or expired)', async () => {
    const cookies = setCookies(await webLogin().expect(201));
    const refreshOnly = `odc_rt=${cookieValue(cookies, 'odc_rt')}`;

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', refreshOnly)
      .expect(403);

    const logout = await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', refreshOnly)
      .set(XHR)
      .expect(201);
    expect(setCookies(logout).join('|')).toContain('odc_rt=;');

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', refreshOnly)
      .set(XHR)
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', 'odc_rt=fake-unknown')
      .set(XHR)
      .expect(401);
  });

  it('ends cookie sessions when the password changes', async () => {
    const other = await registerUser(app);
    const cookies = setCookies(
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .set('X-Client', 'web')
        .send({ email: other.email, password: other.password })
        .expect(201),
    );
    await request(app.getHttpServer())
      .put('/api/user')
      .set('Cookie', cookieHeader(cookies))
      .set(XHR)
      .send({
        password: 'fake-NewPassw0rd-e2e',
        passwordConfirmation: 'fake-NewPassw0rd-e2e',
      })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(cookies))
      .set(XHR)
      .expect(401);
  });
});
