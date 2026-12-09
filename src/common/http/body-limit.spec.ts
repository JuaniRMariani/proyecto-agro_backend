import {
  Body,
  Controller,
  HttpCode,
  INestApplication,
  Post,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { SYNC_MAX_ITEMS } from '../../modules/cow/dto/synchronize.dto';
import { configureBodyParsers } from './security.config';

@Controller()
class EchoController {
  @Post('echo')
  @HttpCode(200)
  echo(@Body() body: { scores?: unknown[]; cows?: unknown[] }) {
    return { scores: body.scores?.length, cows: body.cows?.length };
  }
}

/** Largest score the DTO accepts, using 3-byte UTF-8 characters. */
function largestScore(i: number) {
  const wide = (n: number) => 'ñ€'.repeat(n / 2).padEnd(n, '€');
  return {
    id: '73583dc2-e179-4931-b495-1f85c1382152',
    clientId: '9a0e8f4b-3c5d-4e6f-8a7b-1c2d3e4f5a6b',
    appliedReviewId: '9a0e8f4b-3c5d-4e6f-8a7b-1c2d3e4f5a6b',
    cowTagNumber: wide(50),
    score: '3.0-3.7',
    modelScore: '3.0-3.7',
    scoreSource: 'producer_override',
    overrideReason: wide(300),
    overriddenAt: 1769017035502 + i,
    recordedAt: 1769017035502,
    observation: wide(1000),
    updatedAt: 1769017035502,
    createdAt: 1769017035502,
    syncAt: 1769017035502,
    deleted: false,
    imageUrl: `https://res.cloudinary.com/x/image/upload/${'a'.repeat(450)}`,
    imagePublicId: 'b'.repeat(255),
  };
}

function largestCow(i: number) {
  const wide = (n: number) => '€'.repeat(n);
  return {
    tagNumber: `${i}`.padEnd(50, '€'),
    breed: wide(100),
    location: wide(200),
    weight: 900,
    updatedAt: 1769017035502,
    createdAt: 1769017035502,
    syncAt: 1769017035502,
    deleted: false,
  };
}

describe('request body limit', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [EchoController],
    }).compile();
    const expressApp = moduleRef.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    configureBodyParsers(expressApp);
    app = expressApp;
    await app.init();
  });

  afterAll(() => app.close());

  it('accepts a full worst-case sync payload (500 cows + 500 scores)', async () => {
    const payload = {
      cows: Array.from({ length: SYNC_MAX_ITEMS }, (_, i) => largestCow(i)),
      scores: Array.from({ length: SYNC_MAX_ITEMS }, (_, i) => largestScore(i)),
    };
    const bytes = Buffer.byteLength(JSON.stringify(payload));
    expect(bytes).toBeGreaterThan(2 * 1024 * 1024);
    expect(bytes).toBeLessThan(5 * 1024 * 1024);

    await request(app.getHttpServer() as App)
      .post('/echo')
      .send(payload)
      .expect(200, { scores: SYNC_MAX_ITEMS, cows: SYNC_MAX_ITEMS });
  });

  it('still rejects bodies over the limit with 413', async () => {
    await request(app.getHttpServer() as App)
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ blob: 'x'.repeat(6 * 1024 * 1024) }))
      .expect(413);
  });
});
