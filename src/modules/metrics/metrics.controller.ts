import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { SkipCookieCsrf } from '../../common/auth/cookie-csrf.guard';
import { ResponseMessage } from '../../common/decorators/response-message.decorator';
import { AdminGuard } from './admin.guard';
import { AccountsQueryDto } from './dto/accounts-query.dto';
import { MetricsQueryDto } from './dto/metrics-query.dto';
import { TrackEventDto } from './dto/track-event.dto';
import { MetricsService } from './metrics.service';
import type { AccountsPage, MetricsSummary } from './metrics.types';

@Controller('metrics')
@ApiTags('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  /** Public: the website reports anonymous events here. */
  @Post('events')
  @SkipCookieCsrf()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  track(@Body() event: TrackEventDto, @Req() request: Request): Promise<void> {
    return this.metricsService.track(event, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    });
  }

  @Get('summary')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @ResponseMessage('Métricas obtenidas exitosamente')
  @ApiBearerAuth()
  @ApiOkResponse({ description: 'Totales de la web y la app (solo admins).' })
  summary(@Query() query: MetricsQueryDto): Promise<MetricsSummary> {
    return this.metricsService.summary(query.days);
  }

  @Get('accounts')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @ResponseMessage('Cuentas obtenidas exitosamente')
  @ApiBearerAuth()
  @ApiOkResponse({ description: 'Cuentas creadas, por página (solo admins).' })
  accounts(@Query() query: AccountsQueryDto): Promise<AccountsPage> {
    return this.metricsService.listAccounts(query);
  }
}
