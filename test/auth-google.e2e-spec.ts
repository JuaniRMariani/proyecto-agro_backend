import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import {
  type GoogleIdentity,
  GoogleIdTokenVerifier,
} from '../src/modules/auth/google/google-id-token.verifier';
import { bearer, createTestApp, registerUser } from './helpers/app';

const ANDROID = { 'X-Client': 'android' };

interface Session {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string };
}

describe('Google sign-in (e2e)', () => {
  let app: NestExpressApplication;
  let verify: jest.SpyInstance;

  const http = () => request(app.getHttpServer());
  const googleLogin = (identity: GoogleIdentity) => {
    verify.mockResolvedValueOnce(identity);
    return http()
      .post('/api/auth/google')
      .set(ANDROID)
      .send({ idToken: 'fake-google-id-token' });
  };
  const profile = (accessToken: string) =>
    http()
      .get('/api/user')
      .set({ Authorization: `Bearer ${accessToken}` });

  beforeAll(async () => {
    app = await createTestApp();
    // Only Google's signature check is replaced; everything else is real.
    verify = jest.spyOn(app.get(GoogleIdTokenVerifier), 'verify');
  });
  afterAll(async () => {
    await app.close();
  });

  it('creates an account and finds it again by its Google id', async () => {
    const identity = {
      sub: 'sub-new',
      email: 'google-new@example.com',
      fullName: 'Google New',
    };
    const first = (await googleLogin(identity).expect(200)).body
      .data as Session;
    const second = (await googleLogin(identity).expect(200)).body
      .data as Session;
    expect(second.user.id).toBe(first.user.id);
    // Signing in again must not close the other sessions.
    await profile(first.accessToken).expect(200);
  });

  it('locks out whoever pre-registered the email once its owner uses Google', async () => {
    const squatter = await registerUser(app, {
      email: 'victim@example.com',
    });
    const credentials = { email: squatter.email, password: squatter.password };
    const old = (
      await http()
        .post('/api/auth/login')
        .set(ANDROID)
        .send(credentials)
        .expect(201)
    ).body.data as Session;

    const owner = (
      await googleLogin({
        sub: 'sub-victim',
        email: 'victim@example.com',
        fullName: 'Victim',
      }).expect(200)
    ).body.data as Session;
    expect(owner.user.id).toBe(squatter.id);

    await http().post('/api/auth/login').send(credentials).expect(401);
    await http().get('/api/user').set(bearer(squatter)).expect(401);
    await http()
      .post('/api/auth/refresh')
      .set(ANDROID)
      .send({ refreshToken: old.refreshToken })
      .expect(401);

    await profile(owner.accessToken).expect(200);
    await http()
      .post('/api/auth/refresh')
      .set(ANDROID)
      .send({ refreshToken: owner.refreshToken })
      .expect(200);
  });

  it('drops the Google link when the account takes another email', async () => {
    const identity = {
      sub: 'sub-mover',
      email: 'mover@example.com',
      fullName: 'Mover',
    };
    const mover = (await googleLogin(identity).expect(200)).body
      .data as Session;
    await http()
      .put('/api/user')
      .set({ Authorization: `Bearer ${mover.accessToken}` })
      .send({ email: 'target@example.com' })
      .expect(200);

    const again = (await googleLogin(identity).expect(200)).body
      .data as Session;
    expect(again.user.id).not.toBe(mover.user.id);
  });

  it('keeps the link when the profile is saved with the same email', async () => {
    const identity = {
      sub: 'sub-same',
      email: 'same@example.com',
      fullName: 'Same',
    };
    const session = (await googleLogin(identity).expect(200)).body
      .data as Session;
    await http()
      .put('/api/user')
      .set({ Authorization: `Bearer ${session.accessToken}` })
      .send({ email: 'Same@example.com', fullName: 'Renamed' })
      .expect(200);
    const again = (await googleLogin(identity).expect(200)).body
      .data as Session;
    expect(again.user.id).toBe(session.user.id);
  });

  it('refuses a second Google account on a linked user', async () => {
    const email = 'linked@example.com';
    await googleLogin({ sub: 'sub-a', email, fullName: 'A' }).expect(200);
    await googleLogin({ sub: 'sub-b', email, fullName: 'B' }).expect(409);
  });
});
