import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';

export async function createTestApp(): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  configureApp(app);
  await app.init();
  return app;
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  accessToken: string;
}

let counter = 0;

export async function registerUser(
  app: NestExpressApplication,
  overrides: { email?: string } = {},
): Promise<TestUser> {
  counter += 1;
  const email = overrides.email ?? `e2e-${Date.now()}-${counter}@example.com`;
  const password = ['E2e', 'user', String(counter), 'x9'].join('-');
  const response = await request(app.getHttpServer())
    .post('/api/auth/register')
    .send({
      email,
      fullName: 'E2E User',
      password,
      passwordConfirmation: password,
    })
    .expect(201);
  const body = response.body as {
    data: { accessToken: string; user: { id: string } };
  };
  return {
    id: body.data.user.id,
    email: email.trim().toLowerCase(),
    password,
    accessToken: body.data.accessToken,
  };
}

export function bearer(user: TestUser): { Authorization: string } {
  return { Authorization: `Bearer ${user.accessToken}` };
}
