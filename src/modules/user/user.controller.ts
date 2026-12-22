import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthenticatedRequest } from '../../common/auth/authenticated-request.interface';
import { ResponseMessage } from '../../common/decorators/response-message.decorator';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { UserProfileResponseDto } from './dto/user-profile-response.dto';
import { UserService } from './user.service';
import { ProfessionalVerificationService } from './professional-verification/professional-verification.service';
import { RequestProfessionalVerificationDto } from './professional-verification/dto/request-professional-verification.dto';
import {
  UserDataExportService,
  type UserDataExport,
} from './data-export/user-data-export.service';
import { AccountDeletionService } from './account-deletion/account-deletion.service';
import { ProfessionalVerificationResponseDto } from './professional-verification/dto/professional-verification-response.dto';

@Controller('user')
@ApiTags('user')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
export class UserController {
  constructor(
    private readonly userService: UserService,
    private readonly professionalVerificationService: ProfessionalVerificationService,
    private readonly accountDeletionService: AccountDeletionService,
    private readonly dataExportService: UserDataExportService,
  ) {}

  @ResponseMessage('Usuario obtenido exitosamente')
  @Get()
  @ApiOkResponse({ type: UserProfileResponseDto })
  getProfile(
    @Request() request: AuthenticatedRequest,
  ): Promise<UserProfileResponseDto> {
    return this.buildProfile(request.user.userId);
  }

  @ResponseMessage('Usuario obtenido exitosamente')
  @Get('me')
  @ApiOkResponse({ type: UserProfileResponseDto })
  getMe(
    @Request() request: AuthenticatedRequest,
  ): Promise<UserProfileResponseDto> {
    return this.buildProfile(request.user.userId);
  }

  @ResponseMessage('Exportación de datos generada exitosamente')
  @Get('me/export')
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @ApiOkResponse({
    description:
      'Perfil, vacas, análisis, vínculos y devoluciones del usuario. Sin hashes de contraseña ni datos privados de otros usuarios.',
  })
  exportMyData(
    @Request() request: AuthenticatedRequest,
  ): Promise<UserDataExport> {
    return this.dataExportService.export(request.user.userId);
  }

  @ResponseMessage('Solicitud de verificación profesional enviada')
  @Post('me/professional-verification')
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @HttpCode(HttpStatus.CREATED)
  @ApiCreatedResponse({ type: ProfessionalVerificationResponseDto })
  requestProfessionalVerification(
    @Request() request: AuthenticatedRequest,
    @Body() body: RequestProfessionalVerificationDto,
  ): Promise<ProfessionalVerificationResponseDto> {
    return this.professionalVerificationService.submit(
      request.user.userId,
      body,
    );
  }

  @ResponseMessage('Usuario obtenido exitosamente')
  @Get(':id')
  @ApiOkResponse({ type: UserResponseDto })
  getUserById(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() request: AuthenticatedRequest,
  ): Promise<UserResponseDto | null> {
    this.assertSelf(id, request.user.userId);
    return this.userService.getUserById(request.user.userId);
  }

  @ResponseMessage('Usuario actualizado exitosamente')
  @Put()
  @ApiOkResponse({ type: UserResponseDto })
  updateUser(
    @Request() request: AuthenticatedRequest,
    @Body() updatedUser: UpdateUserDto,
  ): Promise<UserResponseDto | null> {
    return this.userService.updateUser(request.user.userId, updatedUser);
  }

  @Delete('me')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description:
      'Cuenta eliminada. Borra vacas, análisis e imágenes; desvincula accesos profesionales y anonimiza devoluciones escritas.',
  })
  deleteMe(@Request() request: AuthenticatedRequest): Promise<void> {
    return this.accountDeletionService.deleteAccount(request.user.userId);
  }

  private async buildProfile(userId: string): Promise<UserProfileResponseDto> {
    const user = await this.userService.getUserById(userId);
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    const professionalVerification =
      await this.professionalVerificationService.getStatus(user);
    return new UserProfileResponseDto({
      ...user,
      ...(await this.userService.getAdminFlag(userId)),
      professionalVerification,
    });
  }

  private assertSelf(requestedUserId: string, actorUserId: string): void {
    if (requestedUserId !== actorUserId) {
      throw new NotFoundException('Usuario no encontrado');
    }
  }
}
