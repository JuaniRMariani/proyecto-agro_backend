import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { EarlyAccessRequest } from '../src/modules/early-access/early-access-request.entity';
import {
  bearer,
  createTestApp,
  registerUser,
  type TestUser,
} from './helpers/app';

describe('Early access (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let admin: TestUser;

  const ask = (body: object) =>
    request(app.getHttpServer()).post('/api/early-access').send(body);
  const list = async (): Promise<EarlyAccessRequest[]> => {
    const response = await request(app.getHttpServer())
      .get('/api/early-access')
      .set(bearer(admin))
      .expect(200);
    return (response.body as { data: EarlyAccessRequest[] }).data;
  };

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    admin = await registerUser(app);
    await dataSource.query(`UPDATE "user" SET "isAdmin" = true WHERE id = $1`, [
      admin.id,
    ]);
  });
  beforeEach(() => dataSource.query('DELETE FROM "early_access_requests"'));
  afterAll(() => app.close());

  it('keeps one request per email, and asking again can only add the test', async () => {
    await ask({ email: ' Ana@Example.com ', wantsToTest: false }).expect(204);
    expect(await list()).toMatchObject([
      { email: 'ana@example.com', wantsToTest: false },
    ]);
    await ask({ email: 'ana@example.com', wantsToTest: true }).expect(204);
    await ask({ email: 'ana@example.com', wantsToTest: false }).expect(204);
    expect(await list()).toMatchObject([
      { email: 'ana@example.com', wantsToTest: true },
    ]);
  });

  it('rejects bad data and drops bots without telling them', async () => {
    await ask({ email: 'no-es-un-email', wantsToTest: true }).expect(400);
    await ask({ email: 'ana@example.com' }).expect(400);
    await ask({
      email: 'bot@example.com',
      wantsToTest: true,
      website: 'https://spam.example',
    }).expect(204);
    expect(await list()).toEqual([]);
  });

  it('only lets admins see and delete requests', async () => {
    await ask({ email: 'ana@example.com', wantsToTest: true }).expect(204);
    const [{ id }] = await list();
    const user = await registerUser(app);
    const server = app.getHttpServer();
    const path = `/api/early-access/${id}`;

    await request(server).get('/api/early-access').expect(401);
    await request(server)
      .get('/api/early-access')
      .set(bearer(user))
      .expect(403);
    await request(server).delete(path).expect(401);
    await request(server).delete(path).set(bearer(user)).expect(403);

    await request(server).delete(path).set(bearer(admin)).expect(204);
    await request(server).delete(path).set(bearer(admin)).expect(404);
    expect(await list()).toEqual([]);
  });
});
