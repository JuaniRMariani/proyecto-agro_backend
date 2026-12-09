import { Controller, Get, Logger, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { DataSource } from 'typeorm';
import type { Response } from 'express';

export interface HealthStatus {
  status: 'ok' | 'error';
  db: 'ok' | 'error';
}

/** Liveness/readiness probe for Docker and nginx. Public and unthrottled. */
@Controller('health')
@ApiTags('health')
@SkipThrottle()
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly dataSource: DataSource) {}

  @Get()
  @ApiOkResponse({ schema: { example: { status: 'ok', db: 'ok' } } })
  @ApiServiceUnavailableResponse({
    schema: { example: { status: 'error', db: 'error' } },
  })
  async check(@Res() response: Response): Promise<void> {
    // @Res() bypasses the response envelope so probes get a flat body.
    try {
      await this.dataSource.query('SELECT 1');
      response
        .status(200)
        .json({ status: 'ok', db: 'ok' } satisfies HealthStatus);
    } catch (error) {
      this.logger.error(
        `Database health check failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      response
        .status(503)
        .json({ status: 'error', db: 'error' } satisfies HealthStatus);
    }
  }
}
