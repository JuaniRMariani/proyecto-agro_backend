import { ApiProperty } from '@nestjs/swagger';
import { IsUUID, Matches } from 'class-validator';

export class VerifyPasswordResetDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'RequestId debe ser un UUID válido' })
  requestId: string;

  @ApiProperty({ example: '123456', pattern: '^\\d{6}$' })
  @Matches(/^\d{6}$/, {
    message: 'El código debe tener exactamente 6 dígitos',
  })
  code: string;
}
