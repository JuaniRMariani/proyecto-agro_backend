import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import {
  bearer,
  createTestApp,
  registerUser,
  type TestUser,
} from './helpers/app';

interface CowBody {
  id: string;
  tagNumber: string;
  weight: number;
  location: string | null;
  userId: string;
  bodyConditionScores?: Array<{ location: string | null; clientId: string }>;
}

describe('Cows (e2e)', () => {
  let app: NestExpressApplication;
  let alice: TestUser;
  let bob: TestUser;

  const http = () => request(app.getHttpServer());
  const listCows = async (user: TestUser): Promise<CowBody[]> =>
    (await http().get('/api/cows').set(bearer(user)).expect(200)).body
      .data as CowBody[];
  const sync = (user: TestUser, body: unknown) =>
    http()
      .post('/api/cows/synchronize')
      .set(bearer(user))
      .send(body as object);

  beforeAll(async () => {
    app = await createTestApp();
    alice = await registerUser(app);
    bob = await registerUser(app);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('tag numbers are unique per owner', () => {
    it('lets two owners use the same tag and never leaks the other one', async () => {
      await http()
        .post('/api/cows')
        .set(bearer(alice))
        .send({ tagNumber: 'SHARED-1', weight: 400 })
        .expect(201);
      const bobCow = await http()
        .post('/api/cows')
        .set(bearer(bob))
        .send({ tagNumber: 'SHARED-1', weight: 500 })
        .expect(201);
      expect(bobCow.body.data.userId).toBe(bob.id);

      const lookup = await http()
        .get('/api/cows/tag/SHARED-1')
        .set(bearer(bob))
        .expect(200);
      expect(lookup.body.data.weight).toBe(500);

      const dup = await http()
        .post('/api/cows')
        .set(bearer(alice))
        .send({ tagNumber: 'SHARED-1' })
        .expect(409);
      expect(dup.body.message).toBe(
        'A cow with this tag number already exists',
      );
    });

    it('answers identically for foreign ids and missing ids', async () => {
      const bobCowId = (await listCows(bob))[0].id;
      const foreign = await http()
        .get(`/api/cows/${bobCowId}`)
        .set(bearer(alice))
        .expect(404);
      const missing = await http()
        .get('/api/cows/00000000-0000-4000-8000-000000000000')
        .set(bearer(alice))
        .expect(404);
      expect(foreign.body.message).toBe(missing.body.message);
    });
  });

  it('clears the weight with null and keeps it when omitted', async () => {
    const created = await http()
      .post('/api/cows')
      .set(bearer(alice))
      .send({ tagNumber: 'WEIGHT-1', weight: 400 })
      .expect(201);
    const { id } = created.body.data as CowBody;
    const update = async (body: object): Promise<number> =>
      (
        (
          await http()
            .put(`/api/cows/${id}`)
            .set(bearer(alice))
            .send(body)
            .expect(200)
        ).body.data as CowBody
      ).weight;
    expect(await update({ breed: 'Angus' })).toBe(400);
    expect(await update({ weight: null })).toBe(0);
  });

  describe('synchronize', () => {
    it('accepts cows without weight and persists locations', async () => {
      const result = await sync(alice, {
        cows: [{ tagNumber: 'SYNC-LOC', location: 'Salta, Argentina' }],
        scores: [
          {
            cowTagNumber: 'SYNC-LOC',
            clientId: '11111111-1111-4111-8111-111111111111',
            score: '3.0-3.7',
            recordedAt: 1769017035502,
            location: 'Potrero Norte',
          },
        ],
      }).expect(201);

      expect(result.body.data.cows.created).toBe(1);
      expect(result.body.data.scores.created).toBe(1);
      const cow = (result.body.data.data as CowBody[]).find(
        (c) => c.tagNumber === 'SYNC-LOC',
      )!;
      expect(cow.location).toBe('Salta, Argentina');
      expect(cow.weight).toBe(0);
      expect(cow.bodyConditionScores?.[0].location).toBe('Potrero Norte');

      const update = await sync(alice, {
        cows: [
          {
            tagNumber: 'SYNC-LOC',
            location: 'Jujuy',
            weight: 410.5,
            updatedAt: Date.now() + 60_000,
          },
        ],
      }).expect(201);
      const updated = (update.body.data.data as CowBody[]).find(
        (c) => c.tagNumber === 'SYNC-LOC',
      )!;
      expect(updated.location).toBe('Jujuy');
      expect(updated.weight).toBe(410.5);
    });

    it('is all-or-nothing: a failure in the batch rolls everything back', async () => {
      const before = (await listCows(alice)).length;
      const response = await sync(alice, {
        cows: [{ tagNumber: 'ROLLBACK-1', weight: 300 }],
        // Score without recordedAt makes the service reject the batch after
        // the cow above was already written inside the transaction.
        scores: [{ cowTagNumber: 'ROLLBACK-1', score: '3.0-3.7' }],
      }).expect(400);
      expect(response.body.success).toBe(false);

      const after = await listCows(alice);
      expect(after).toHaveLength(before);
      expect(after.some((cow) => cow.tagNumber === 'ROLLBACK-1')).toBe(false);
    });

    it('is idempotent when the same payload is resent', async () => {
      const payload = { cows: [{ tagNumber: 'IDEMP-1', weight: 100 }] };
      const first = await sync(alice, payload).expect(201);
      const second = await sync(alice, payload).expect(201);
      expect(first.body.data.cows.created).toBe(1);
      expect(second.body.data.cows.created).toBe(0);
    });

    it('rejects image URLs outside our Cloudinary cloud', async () => {
      const base = {
        cows: [{ tagNumber: 'IMG-1' }],
      };
      const bad = (imageUrl: string | null) =>
        sync(alice, {
          ...base,
          scores: [
            {
              cowTagNumber: 'IMG-1',
              score: '3.0-3.7',
              recordedAt: 1769017035502,
              imageUrl,
            },
          ],
        });
      await bad(
        'https://evil.example.com/fake-cloud/image/upload/a.jpg',
      ).expect(400);
      await bad(
        'http://res.cloudinary.com/fake-cloud/image/upload/a.jpg',
      ).expect(400);
      await bad(
        'https://res.cloudinary.com/other-cloud/image/upload/a.jpg',
      ).expect(400);
      await bad(null).expect(201);
    });

    it('rejects oversized batches', async () => {
      const cows = Array.from({ length: 501 }, (_, i) => ({
        tagNumber: `BIG-${i}`,
      }));
      await sync(alice, { cows }).expect(400);
    });
  });

  describe('consent-based transfers', () => {
    let carol: TestUser;
    let cowId: string;

    beforeAll(async () => {
      carol = await registerUser(app);
      cowId = (
        await http()
          .post('/api/cows')
          .set(bearer(alice))
          .send({ tagNumber: 'XFER-1', weight: 450 })
          .expect(201)
      ).body.data.id;
    });

    const requestTransfer = (to: string) =>
      http()
        .post(`/api/cows/${cowId}/transfer`)
        .set(bearer(alice))
        .send({ newUserId: to, reason: 'Venta' });

    it('returns 404 for a nonexistent recipient and 400 for yourself', async () => {
      await requestTransfer('00000000-0000-4000-8000-000000000000').expect(404);
      await requestTransfer(alice.id).expect(400);
    });

    it('creates a pending request without moving ownership', async () => {
      const created = await requestTransfer(carol.id).expect(201);
      expect(created.body.data.status).toBe('pending');
      expect(created.body.data.toUserId).toBe(carol.id);

      expect((await listCows(carol)).some((c) => c.id === cowId)).toBe(false);
      expect((await listCows(alice)).some((c) => c.id === cowId)).toBe(true);
      await requestTransfer(carol.id).expect(409);
    });

    it('lists the incoming request only for the recipient', async () => {
      const incoming = await http()
        .get('/api/cows/transfers/incoming')
        .set(bearer(carol))
        .expect(200);
      expect(incoming.body.data).toHaveLength(1);
      expect(incoming.body.data[0]).toMatchObject({
        cowId,
        tagNumber: 'XFER-1',
        fromUserId: alice.id,
        status: 'pending',
      });
      expect(JSON.stringify(incoming.body)).not.toContain(alice.email);

      const none = await http()
        .get('/api/cows/transfers/incoming')
        .set(bearer(bob))
        .expect(200);
      expect(none.body.data).toHaveLength(0);
    });

    it('only the recipient can respond; accepting moves the cow', async () => {
      const transferId = (
        await http()
          .get('/api/cows/transfers/incoming')
          .set(bearer(carol))
          .expect(200)
      ).body.data[0].id as string;

      await http()
        .post(`/api/cows/transfers/${transferId}/accept`)
        .set(bearer(bob))
        .expect(404);
      await http()
        .post(`/api/cows/transfers/${transferId}/accept`)
        .set(bearer(alice))
        .expect(404);

      const accepted = await http()
        .post(`/api/cows/transfers/${transferId}/accept`)
        .set(bearer(carol))
        .expect(200);
      expect(accepted.body.data.userId).toBe(carol.id);

      expect((await listCows(carol)).some((c) => c.id === cowId)).toBe(true);
      expect((await listCows(alice)).some((c) => c.id === cowId)).toBe(false);
      await http()
        .post(`/api/cows/transfers/${transferId}/accept`)
        .set(bearer(carol))
        .expect(409);

      const history = await http()
        .get(`/api/cows/${cowId}/history`)
        .set(bearer(carol))
        .expect(200);
      expect(history.body.data[0]).toMatchObject({
        previousUserId: alice.id,
        newUserId: carol.id,
      });
    });

    it('rejecting keeps the cow with its owner and frees it for new requests', async () => {
      const aliceCow = (
        await http()
          .post('/api/cows')
          .set(bearer(alice))
          .send({ tagNumber: 'XFER-2' })
          .expect(201)
      ).body.data.id as string;
      const created = await http()
        .post(`/api/cows/${aliceCow}/transfer`)
        .set(bearer(alice))
        .send({ newUserId: bob.id })
        .expect(201);
      await http()
        .post(`/api/cows/transfers/${created.body.data.id}/reject`)
        .set(bearer(bob))
        .expect(200);
      expect((await listCows(alice)).some((c) => c.id === aliceCow)).toBe(true);

      const again = await http()
        .post(`/api/cows/${aliceCow}/transfer`)
        .set(bearer(alice))
        .send({ newUserId: bob.id })
        .expect(201);
      await http()
        .post(`/api/cows/transfers/${again.body.data.id}/cancel`)
        .set(bearer(alice))
        .expect(200);
    });

    it('refuses to accept when the recipient already owns that tag', async () => {
      await http()
        .post('/api/cows')
        .set(bearer(bob))
        .send({ tagNumber: 'XFER-DUP' })
        .expect(201);
      const mine = (
        await http()
          .post('/api/cows')
          .set(bearer(alice))
          .send({ tagNumber: 'XFER-DUP' })
          .expect(201)
      ).body.data.id as string;
      const created = await http()
        .post(`/api/cows/${mine}/transfer`)
        .set(bearer(alice))
        .send({ newUserId: bob.id })
        .expect(201);
      const accept = await http()
        .post(`/api/cows/transfers/${created.body.data.id}/accept`)
        .set(bearer(bob))
        .expect(409);
      expect(accept.body.message).toBe('Ya tenés una vaca con esa caravana');
      expect((await listCows(alice)).some((c) => c.id === mine)).toBe(true);
    });
  });
});
