import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { isProfessionalAccountRole } from '../account-role.enum';
import { User } from '../user.entity';
import { ProfessionalVerificationRequest } from './professional-verification-request.entity';
import { ProfessionalVerificationStatus } from './professional-verification-status.enum';
import { RequestProfessionalVerificationDto } from './dto/request-professional-verification.dto';
import { ProfessionalVerificationResponseDto } from './dto/professional-verification-response.dto';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === '23505'
  );
}

@Injectable()
export class ProfessionalVerificationService {
  constructor(
    @InjectRepository(ProfessionalVerificationRequest)
    private readonly requests: Repository<ProfessionalVerificationRequest>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  async submit(
    userId: string,
    dto: RequestProfessionalVerificationDto,
  ): Promise<ProfessionalVerificationResponseDto> {
    const user = await this.users.findOneBy({ id: userId });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    if (isProfessionalAccountRole(user.role)) {
      throw new ConflictException('Tu cuenta ya tiene un rol profesional');
    }

    const existing = await this.requests.findOneBy({ userId });
    if (existing?.status === ProfessionalVerificationStatus.APPROVED) {
      throw new ConflictException(
        'Tu verificación profesional ya fue aprobada',
      );
    }

    // A pending request can be corrected and a rejected one can be resubmitted.
    const request =
      existing ??
      this.requests.create({ userId, notes: null, reviewedAt: null });
    request.requestedRole = dto.role;
    request.licenseNumber = dto.licenseNumber;
    request.notes = dto.notes?.length ? dto.notes : null;
    request.status = ProfessionalVerificationStatus.PENDING;
    request.reviewedAt = null;

    try {
      const saved = await this.requests.save(request);
      return new ProfessionalVerificationResponseDto({
        status: saved.status,
        role: saved.requestedRole,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Ya tenés una solicitud de verificación en curso',
        );
      }
      throw error;
    }
  }

  async getStatus(
    user: Pick<User, 'id' | 'role'>,
  ): Promise<ProfessionalVerificationResponseDto> {
    const request = await this.requests.findOneBy({ userId: user.id });
    if (request) {
      return new ProfessionalVerificationResponseDto({
        status: request.status,
        role: request.requestedRole,
      });
    }
    // Accounts that already had a professional role before manual
    // verification existed keep it and are reported as approved.
    if (isProfessionalAccountRole(user.role)) {
      return new ProfessionalVerificationResponseDto({
        status: ProfessionalVerificationStatus.APPROVED,
        role: user.role,
      });
    }
    return new ProfessionalVerificationResponseDto({ status: 'none' });
  }
}
