import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AccountRole } from '../../account-role.enum';
import type { ProfessionalVerificationPublicStatus } from '../professional-verification-status.enum';

export class ProfessionalVerificationResponseDto {
  @ApiProperty({
    enum: ['none', 'pending', 'approved', 'rejected'],
    example: 'pending',
  })
  status: ProfessionalVerificationPublicStatus;

  @ApiPropertyOptional({
    enum: [AccountRole.VETERINARIAN, AccountRole.PROFESSIONAL],
    description: 'Rol solicitado (ausente cuando status es none)',
  })
  role?: AccountRole;

  constructor(partial: ProfessionalVerificationResponseDto) {
    Object.assign(this, partial);
  }
}
