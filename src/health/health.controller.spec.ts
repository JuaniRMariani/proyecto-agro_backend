import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { Response } from 'express';
import { HealthController } from './health.controller';

function mockResponse() {
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  return { response: { status } as unknown as Response, status, json };
}

describe('HealthController', () => {
  afterEach(() => jest.restoreAllMocks());

  it('returns 200 when the database answers', async () => {
    const query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    const { response, status, json } = mockResponse();

    await new HealthController({ query } as unknown as DataSource).check(
      response,
    );

    expect(query).toHaveBeenCalledWith('SELECT 1');
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({ status: 'ok', db: 'ok' });
  });

  it('returns 503 when the database fails', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const query = jest.fn().mockRejectedValue(new Error('down'));
    const { response, status, json } = mockResponse();

    await new HealthController({ query } as unknown as DataSource).check(
      response,
    );

    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({ status: 'error', db: 'error' });
  });
});
