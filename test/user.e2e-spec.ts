import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AuthCleanupService } from '../src/modules/auth/auth-cleanup.service';
import {
  bearer,
  createTestApp,
  registerUser,
  type TestUser,
} from './helpers/app';

describe('User (e2e)', () => {
  let app: NestExpressApplication;
  let alice: TestUser;
  let bob: TestUser;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    alice = await registerUser(app);
    bob = await registerUser(app);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('email normalization', () => {
    it('lowercases emails on register and update so login never breaks', async () => {
      const mixed = await registerUser(app, {
        email: `  Mixed.Case-${Date.now()}@Example.COM `,
      });
      await http()
        .post('/api/auth/login')
        .send({ email: mixed.email.toUpperCase(), password: mixed.password })
        .expect(201);

      const newEmail = `Changed.${Date.now()}@Example.com`;
      const updated = await http()
        .put('/api/user')
        .set(bearer(mixed))
        .send({ email: ` ${newEmail} ` })
        .expect(200);
      expect(updated.body.data.email).toBe(newEmail.toLowerCase());

      await http()
        .post('/api/auth/login')
        .send({ email: newEmail, password: mixed.password })
        .expect(201);
    });
  });

  describe('GET /api/user/me/export', () => {
    it('exports the account data without secrets or other users data', async () => {
      await http()
        .post('/api/cows/synchronize')
        .set(bearer(alice))
        .send({
          cows: [{ tagNumber: 'EXP-1', location: 'Chaco' }],
          scores: [
            {
              cowTagNumber: 'EXP-1',
              score: '3.0-3.7',
              recordedAt: 1769017035502,
              observation: 'Buena condición',
            },
          ],
        })
        .expect(201);
      await http()
        .post('/api/cows')
        .set(bearer(bob))
        .send({ tagNumber: 'BOB-ONLY' })
        .expect(201);

      const response = await http()
        .get('/api/user/me/export')
        .set(bearer(alice))
        .expect(200);
      const data = response.body.data;
      const serialized = JSON.stringify(data);

      expect(data.profile).toMatchObject({ id: alice.id, email: alice.email });
      expect(data.cows).toHaveLength(1);
      expect(data.cows[0]).toMatchObject({
        tagNumber: 'EXP-1',
        location: 'Chaco',
        weight: null,
      });
      expect(data.cows[0].scores[0].observation).toBe('Buena condición');
      expect(data.cows[0].ownershipHistory[0]).toMatchObject({
        from: null,
        to: 'self',
      });
      expect(data).toHaveProperty('professionalLinks');
      expect(data.reviews).toEqual({ received: [], written: [] });
      expect(serialized).not.toMatch(/password|tokenVersion/i);
      expect(serialized).not.toContain(bob.email);
      expect(serialized).not.toContain('BOB-ONLY');
    });

    it('requires authentication', async () => {
      await http().get('/api/user/me/export').expect(401);
    });
  });

  describe('auth cleanup job', () => {
    it('deletes consumed and expired password reset challenges only', async () => {
      const dataSource = app.get(DataSource);
      const hash = 'a'.repeat(64);
      const insert = (
        id: string,
        expiresAt: string,
        consumedAt: string | null,
        resetTokenExpiresAt: string | null = null,
      ) =>
        dataSource.query(
          `INSERT INTO "password_reset_challenges" ("id","userId","emailHash","codeHash","expiresAt","consumedAt","resetTokenExpiresAt")
           VALUES ($1, NULL, $2, $2, $3, $4, $5)`,
          [id, hash, expiresAt, consumedAt, resetTokenExpiresAt],
        );
      const past = new Date(Date.now() - 3_600_000).toISOString();
      const future = new Date(Date.now() + 3_600_000).toISOString();
      const ids = {
        consumed: 'c0000000-0000-4000-8000-000000000001',
        expired: 'c0000000-0000-4000-8000-000000000002',
        active: 'c0000000-0000-4000-8000-000000000003',
        verifiedStillValid: 'c0000000-0000-4000-8000-000000000004',
      };
      await insert(ids.consumed, future, past);
      await insert(ids.expired, past, null);
      await insert(ids.active, future, null);
      await insert(ids.verifiedStillValid, past, null, future);

      const removed = await app
        .get(AuthCleanupService)
        .deleteStaleResetChallenges(new Date());
      expect(removed).toBeGreaterThanOrEqual(2);

      const remaining = (
        await dataSource.query<Array<{ id: string }>>(
          `SELECT "id" FROM "password_reset_challenges" WHERE "id" = ANY($1)`,
          [Object.values(ids)],
        )
      ).map((row) => row.id);
      expect(remaining.sort()).toEqual([ids.active, ids.verifiedStillValid]);
    });
  });
});
