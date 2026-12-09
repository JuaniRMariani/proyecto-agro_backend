import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { Response } from 'express';

interface ExceptionPayload {
  message: string | string[];
}

function hasMessage(value: object): value is ExceptionPayload {
  if (!('message' in value)) return false;
  const message = value.message;
  return (
    typeof message === 'string' ||
    (Array.isArray(message) &&
      message.every((item) => typeof item === 'string'))
  );
}

function extractMessage(exceptionResponse: unknown): string {
  if (typeof exceptionResponse === 'string') return exceptionResponse;
  if (
    typeof exceptionResponse === 'object' &&
    exceptionResponse !== null &&
    hasMessage(exceptionResponse)
  ) {
    return Array.isArray(exceptionResponse.message)
      ? exceptionResponse.message.join(', ')
      : exceptionResponse.message;
  }
  return 'Ocurrió un error inesperado';
}

/**
 * Serializes every error with the API envelope. Unexpected (non-HTTP) errors
 * are logged with their stack and answered with a generic 500 so internals
 * such as SQL errors never reach the client.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const isHttp = exception instanceof HttpException;
    if (!isHttp) {
      this.logger.error(
        exception instanceof Error ? exception.message : String(exception),
        exception instanceof Error ? exception.stack : undefined,
      );
    }
    const status = isHttp
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
    // Only server faults are reported; 4xx are the client's problem. This is
    // a no-op unless Sentry was initialized (SENTRY_DSN set).
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      Sentry.captureException(exception);
    }
    response.status(status).json({
      success: false,
      message: isHttp
        ? extractMessage(exception.getResponse())
        : 'Ocurrió un error inesperado',
      statusCode: status,
      timestamp: new Date().toISOString(),
    });
  }
}
