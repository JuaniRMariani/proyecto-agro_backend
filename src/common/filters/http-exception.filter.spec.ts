import * as Sentry from '@sentry/nestjs';
import {
  ArgumentsHost,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

function hostWith(status: jest.Mock): ArgumentsHost {
  return {
    switchToHttp: () => ({ getResponse: () => ({ status }) }),
  } as unknown as ArgumentsHost;
}

jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn() }));

describe('HttpExceptionFilter', () => {
  let json: jest.Mock;
  let status: jest.Mock;
  let logError: jest.SpyInstance;

  beforeEach(() => {
    json = jest.fn();
    status = jest.fn(() => ({ json }));
    logError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('keeps HTTP exception status and message', () => {
    new HttpExceptionFilter().catch(
      new UnauthorizedException('Email o contraseña incorrectos'),
      hostWith(status),
    );
    expect(status).toHaveBeenCalledWith(401);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: 401,
        message: 'Email o contraseña incorrectos',
      }),
    );
  });

  it('hides unexpected errors behind a generic Spanish 500 and logs them', () => {
    new HttpExceptionFilter().catch(
      new Error('column user.tokenVersion does not exist'),
      hostWith(status),
    );
    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Ocurrió un error inesperado' }),
    );
    expect(logError).toHaveBeenCalled();
  });

  it('reports unhandled errors and 5xx to Sentry but not 4xx', () => {
    const capture = Sentry.captureException as jest.Mock;
    capture.mockClear();
    const filter = new HttpExceptionFilter();
    const boom = new Error('boom');
    filter.catch(boom, hostWith(status));
    filter.catch(new InternalServerErrorException('x'), hostWith(status));
    filter.catch(new UnauthorizedException('x'), hostWith(status));
    expect(capture).toHaveBeenCalledTimes(2);
    expect(capture).toHaveBeenCalledWith(boom);
  });
});
