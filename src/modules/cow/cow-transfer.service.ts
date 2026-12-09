import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { User } from '../user/user.entity';
import { Cow } from './cow.entity';
import { CowOwnershipHistory } from './cow-ownership-history.entity';
import { CowTransferRequest } from './cow-transfer-request.entity';
import { CowTransferStatus } from './cow-transfer-status.enum';
import { CowResponseDto } from './dto/cow-response.dto';
import { CowTransferResponseDto } from './dto/cow-transfer-response.dto';
import { TransferCowOwnershipDto } from './dto/transfer-cow-ownership.dto';
import { cowMapperToResponseDto } from './cow.mapper';

const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

/**
 * Consent-based ownership transfer: the owner creates a PENDING request and
 * ownership moves only when the recipient accepts it.
 */
@Injectable()
export class CowTransferService {
  constructor(private readonly dataSource: DataSource) {}

  async request(
    cowId: string,
    ownerId: string,
    dto: TransferCowOwnershipDto,
  ): Promise<CowTransferResponseDto> {
    if (dto.newUserId === ownerId) {
      throw new BadRequestException(
        'No podés transferirte una vaca a vos mismo',
      );
    }
    try {
      return await this.dataSource.transaction(async (manager) => {
        const recipient = await manager.findOneBy(User, { id: dto.newUserId });
        if (!recipient) {
          throw new NotFoundException('Usuario destinatario no encontrado');
        }
        const cow = await manager.findOne(Cow, {
          where: { id: cowId, userId: ownerId, deleted: false },
          lock: { mode: 'pessimistic_write' },
        });
        if (!cow) {
          throw new NotFoundException(
            'Cow not found or you do not have permission',
          );
        }
        const pending = await manager.existsBy(CowTransferRequest, {
          cowId,
          status: CowTransferStatus.PENDING,
        });
        if (pending) {
          throw new ConflictException(
            'Ya hay una transferencia pendiente para esta vaca',
          );
        }
        const saved = await manager.save(
          manager.create(CowTransferRequest, {
            cowId,
            fromUserId: ownerId,
            toUserId: recipient.id,
            reason: dto.reason?.trim() || null,
            status: CowTransferStatus.PENDING,
            respondedAt: null,
          }),
        );
        return this.toDto(manager, saved);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Ya hay una transferencia pendiente para esta vaca',
        );
      }
      throw error;
    }
  }

  async listIncoming(userId: string): Promise<CowTransferResponseDto[]> {
    const requests = await this.dataSource.manager.find(CowTransferRequest, {
      where: { toUserId: userId, status: CowTransferStatus.PENDING },
      relations: { cow: true, fromUser: true },
      order: { createdAt: 'DESC' },
    });
    return requests
      .filter((request) => !request.cow.deleted)
      .map((request) =>
        this.mapRequest(request, request.cow, request.fromUser),
      );
  }

  async accept(id: string, userId: string): Promise<CowResponseDto> {
    const outcome = await this.runLocked(id, async (manager, request) => {
      this.assertRecipient(request, userId);
      this.assertPending(request);
      const cow = await manager.findOne(Cow, {
        where: { id: request.cowId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!cow || cow.deleted || cow.userId !== request.fromUserId) {
        await this.close(manager, request, CowTransferStatus.CANCELLED);
        return { kind: 'unavailable' as const };
      }
      const duplicate = await manager.existsBy(Cow, {
        userId,
        tagNumber: cow.tagNumber,
      });
      if (duplicate) {
        return { kind: 'duplicate' as const };
      }
      cow.userId = userId;
      cow.syncAt = new Date();
      const moved = await manager.save(cow);
      await manager.save(
        manager.create(CowOwnershipHistory, {
          cowId: cow.id,
          previousUserId: request.fromUserId,
          newUserId: userId,
          reason: request.reason || 'Ownership transfer',
        }),
      );
      await this.close(manager, request, CowTransferStatus.ACCEPTED);
      return { kind: 'accepted' as const, cow: moved };
    }).catch((error: unknown) => {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Ya tenés una vaca con esa caravana');
      }
      throw error;
    });

    if (outcome.kind === 'unavailable') {
      throw new ConflictException(
        'La vaca ya no está disponible para transferir',
      );
    }
    if (outcome.kind === 'duplicate') {
      throw new ConflictException('Ya tenés una vaca con esa caravana');
    }
    const mapped = cowMapperToResponseDto(outcome.cow);
    if (!mapped) {
      throw new ConflictException('La vaca ya no está disponible');
    }
    return mapped;
  }

  reject(id: string, userId: string): Promise<CowTransferResponseDto> {
    return this.respond(id, CowTransferStatus.REJECTED, (request) =>
      this.assertRecipient(request, userId),
    );
  }

  cancel(id: string, userId: string): Promise<CowTransferResponseDto> {
    return this.respond(id, CowTransferStatus.CANCELLED, (request) => {
      if (request.fromUserId !== userId) {
        throw new NotFoundException('Transferencia no encontrada');
      }
    });
  }

  private respond(
    id: string,
    status: CowTransferStatus,
    authorize: (request: CowTransferRequest) => void,
  ): Promise<CowTransferResponseDto> {
    return this.runLocked(id, async (manager, request) => {
      authorize(request);
      this.assertPending(request);
      await this.close(manager, request, status);
      return this.toDto(manager, request);
    });
  }

  /** Runs `work` in a transaction holding a row lock on the request. */
  private runLocked<T>(
    id: string,
    work: (manager: EntityManager, request: CowTransferRequest) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      const request = await manager.findOne(CowTransferRequest, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!request) {
        throw new NotFoundException('Transferencia no encontrada');
      }
      return work(manager, request);
    });
  }

  private assertRecipient(request: CowTransferRequest, userId: string): void {
    if (request.toUserId !== userId) {
      throw new NotFoundException('Transferencia no encontrada');
    }
  }

  private assertPending(request: CowTransferRequest): void {
    if (request.status !== CowTransferStatus.PENDING) {
      throw new ConflictException('La transferencia ya fue respondida');
    }
  }

  private async close(
    manager: EntityManager,
    request: CowTransferRequest,
    status: CowTransferStatus,
  ): Promise<void> {
    request.status = status;
    request.respondedAt = new Date();
    await manager.save(request);
  }

  private async toDto(
    manager: EntityManager,
    request: CowTransferRequest,
  ): Promise<CowTransferResponseDto> {
    const [cow, fromUser] = await Promise.all([
      manager.findOneByOrFail(Cow, { id: request.cowId }),
      manager.findOneByOrFail(User, { id: request.fromUserId }),
    ]);
    return this.mapRequest(request, cow, fromUser);
  }

  private mapRequest(
    request: CowTransferRequest,
    cow: Cow,
    fromUser: User,
  ): CowTransferResponseDto {
    return new CowTransferResponseDto({
      id: request.id,
      cowId: request.cowId,
      tagNumber: cow.tagNumber,
      fromUserId: request.fromUserId,
      fromUserName: fromUser.fullName,
      toUserId: request.toUserId,
      reason: request.reason,
      status: request.status,
      createdAt: request.createdAt,
      respondedAt: request.respondedAt,
    });
  }
}
