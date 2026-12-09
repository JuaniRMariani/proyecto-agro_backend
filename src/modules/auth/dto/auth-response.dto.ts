import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserResponseDto } from '../../user/dto/user-response.dto';

export class AuthResponseDto {
  @ApiProperty({ example: 'jwt.token.here' })
  accessToken: string;

  @ApiPropertyOptional({
    example: 'opaque-refresh-token',
    description: 'Only with header `X-Client: android` (60-day, rotating).',
  })
  refreshToken?: string;

  @ApiProperty({ type: UserResponseDto })
  user: UserResponseDto;

  constructor(partial: Partial<AuthResponseDto>) {
    Object.assign(this, partial);
  }
}
