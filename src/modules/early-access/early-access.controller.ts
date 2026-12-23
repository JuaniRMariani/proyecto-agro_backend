import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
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
import { SkipCookieCsrf } from '../../common/auth/cookie-csrf.guard';
import { ResponseMessage } from '../../common/decorators/response-message.decorator';
import { AdminGuard } from '../metrics/admin.guard';
import { RequestEarlyAccessDto } from './dto/request-early-access.dto';
import { EarlyAccessRequest } from './early-access-request.entity';
import { EarlyAccessService } from './early-access.service';

@Controller('early-access')
@ApiTags('early-access')
export class EarlyAccessController {
  constructor(private readonly earlyAccess: EarlyAccessService) {}

  /** Public: the website form. */
  @Post()
  @SkipCookieCsrf()
  @Throttle({ default: { limit: 10, ttl: 10 * 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  request(@Body() dto: RequestEarlyAccessDto): Promise<void> {
    return this.earlyAccess.request(dto);
  }

  @Get()
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @ResponseMessage('Inscripciones obtenidas exitosamente')
  @ApiBearerAuth()
  @ApiOkResponse({ type: [EarlyAccessRequest] })
  list(): Promise<EarlyAccessRequest[]> {
    return this.earlyAccess.list();
  }

  @Delete(':id')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiNoContentResponse()
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.earlyAccess.remove(id);
  }
}
