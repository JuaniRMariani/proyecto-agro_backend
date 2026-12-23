import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { RequestEarlyAccessDto } from './dto/request-early-access.dto';
import { EarlyAccessRequest } from './early-access-request.entity';

@Injectable()
export class EarlyAccessService {
  constructor(
    @InjectRepository(EarlyAccessRequest)
    private readonly requests: Repository<EarlyAccessRequest>,
  ) {}

  /** Same answer for new, repeated and bot requests: it never tells who is in. */
  async request(dto: RequestEarlyAccessDto): Promise<void> {
    if (dto.website) return;
    // Asking again can add the test, but never takes it away.
    await this.requests.query(
      `INSERT INTO "early_access_requests" ("email", "wantsToTest")
       VALUES ($1, $2)
       ON CONFLICT ("email") DO UPDATE
       SET "wantsToTest" = "early_access_requests"."wantsToTest" OR EXCLUDED."wantsToTest"`,
      [dto.email, dto.wantsToTest],
    );
  }

  list(): Promise<EarlyAccessRequest[]> {
    return this.requests.find({ order: { createdAt: 'DESC', id: 'ASC' } });
  }

  async remove(id: string): Promise<void> {
    const { affected } = await this.requests.delete({ id });
    if (!affected) {
      throw new NotFoundException('Inscripción no encontrada');
    }
  }
}
