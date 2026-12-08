import { ApiProperty } from '@nestjs/swagger';
import { UserResponseDto } from './user-response.dto';
import { ProfessionalVerificationResponseDto } from '../professional-verification/dto/professional-verification-response.dto';

export class UserProfileResponseDto extends UserResponseDto {
  @ApiProperty({ type: ProfessionalVerificationResponseDto })
  professionalVerification: ProfessionalVerificationResponseDto;

  constructor(partial: Partial<UserProfileResponseDto>) {
    super(partial);
    Object.assign(this, partial);
  }
}
