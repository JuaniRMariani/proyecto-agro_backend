import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { ICowRepository } from './cow.repository';
import { Cow } from '../cow.entity';
import { BodyConditionScore } from '../body-condition-score.entity';
import { CowOwnershipHistory } from '../cow-ownership-history.entity';
import { CreateCowDto } from '../dto/create-cow.dto';
import { CreateBodyConditionScoreDto } from '../dto/create-body-condition-score.dto';
import { SyncBodyConditionScoreDto } from '../dto/synchronize.dto';
import { CowUpdateData } from './cow.repository';
import type { BcsScore } from '../bcs-score.constants';
import { ScoreSource } from '../score-source.enum';
import {
  applyProducerOverride,
  applyProfessionalScore,
  revertToModelScore,
} from '../bcs-score-provenance';
import { CloudinaryImagePolicy } from '../../image/cloudinary-image.policy';

@Injectable()
export class CowTypeOrmRepository implements ICowRepository {
  private readonly logger = new Logger(CowTypeOrmRepository.name);

  constructor(
    @InjectRepository(Cow)
    private readonly cowRepository: Repository<Cow>,
    @InjectRepository(BodyConditionScore)
    private readonly bcsRepository: Repository<BodyConditionScore>,
    @InjectRepository(CowOwnershipHistory)
    private readonly historyRepository: Repository<CowOwnershipHistory>,
    private readonly dataSource: DataSource,
    private readonly imagePolicy: CloudinaryImagePolicy,
  ) {}

  /**
   * Set only on the instances handed to `runInTransaction` callbacks. Kept out
   * of the constructor so Nest does not try to inject it.
   */
  private tx: EntityManager | null = null;

  private get cows(): Repository<Cow> {
    return this.tx ? this.tx.getRepository(Cow) : this.cowRepository;
  }

  private get scores(): Repository<BodyConditionScore> {
    return this.tx
      ? this.tx.getRepository(BodyConditionScore)
      : this.bcsRepository;
  }

  private get history(): Repository<CowOwnershipHistory> {
    return this.tx
      ? this.tx.getRepository(CowOwnershipHistory)
      : this.historyRepository;
  }

  /**
   * Runs `work` with a repository bound to a single database transaction:
   * everything commits together or is rolled back if `work` throws.
   */
  runInTransaction<T>(work: (repo: ICowRepository) => Promise<T>): Promise<T> {
    if (this.tx) {
      return work(this);
    }
    return this.dataSource.transaction((manager) => {
      const transactional = new CowTypeOrmRepository(
        this.cowRepository,
        this.bcsRepository,
        this.historyRepository,
        this.dataSource,
        this.imagePolicy,
      );
      transactional.tx = manager;
      return work(transactional);
    });
  }

  /** Serializes concurrent syncs of one user for the current transaction. */
  async lockUserSync(userId: string): Promise<void> {
    await (this.tx ?? this.dataSource.manager).query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [`cow-sync:${userId}`],
    );
  }

  async findAll(): Promise<Cow[]> {
    return await this.cows.find({
      where: { deleted: false },
      relations: ['bodyConditionScores'],
      order: { createdAt: 'DESC' },
    });
  }

  async findAllByUserId(userId: string): Promise<Cow[]> {
    return await this.cows.find({
      where: { userId, deleted: false },
      relations: ['bodyConditionScores'],
      order: { createdAt: 'DESC' },
    });
  }

  async findById(id: string): Promise<Cow | null> {
    return await this.cows.findOneBy({ id, deleted: false });
  }

  async findByIdAndUserId(id: string, userId: string): Promise<Cow | null> {
    return await this.cows.findOne({
      where: { id, userId, deleted: false },
    });
  }

  async findByIdWithBcs(id: string): Promise<Cow | null> {
    return await this.cows.findOne({
      where: { id, deleted: false },
      relations: ['bodyConditionScores'],
      order: { bodyConditionScores: { recordedAt: 'DESC' } },
    });
  }

  async findByTagNumber(
    tagNumber: string,
    userId: string,
  ): Promise<Cow | null> {
    return await this.cows.findOneBy({ tagNumber, userId, deleted: false });
  }

  async findByTagNumberIncludingDeleted(
    tagNumber: string,
    userId: string,
  ): Promise<Cow | null> {
    return await this.cows.findOneBy({ tagNumber, userId });
  }

  async create(cowData: CreateCowDto, userId: string): Promise<Cow> {
    const insert = async (manager: EntityManager): Promise<Cow> => {
      const savedCow = await manager.save(
        manager.create(Cow, {
          ...cowData,
          userId,
          deleted: false,
          syncAt: new Date(),
        }),
      );
      await manager.save(
        manager.create(CowOwnershipHistory, {
          cowId: savedCow.id,
          previousUserId: null,
          newUserId: userId,
          reason: 'Initial registration',
        }),
      );
      return savedCow;
    };
    return this.tx ? insert(this.tx) : this.dataSource.transaction(insert);
  }

  async update(
    id: string,
    userId: string,
    cowData: CowUpdateData,
  ): Promise<Cow> {
    // Restoring a soft-deleted cow must be able to find it.
    const existingCow =
      cowData.deleted === false
        ? await this.cows.findOneBy({ id, userId })
        : await this.findByIdAndUserId(id, userId);
    if (!existingCow) {
      throw new NotFoundException(
        'Cow not found or you do not have permission',
      );
    }
    this.cows.merge(existingCow, cowData);
    return await this.cows.save(existingCow);
  }

  async delete(id: string, userId: string): Promise<void> {
    const cow = await this.findByIdAndUserId(id, userId);
    if (!cow) {
      throw new NotFoundException(
        'Cow not found or you do not have permission',
      );
    }
    cow.deleted = true;
    cow.syncAt = new Date();
    await this.cows.save(cow);
  }

  async addBodyConditionScore(
    cowId: string,
    userId: string,
    bcsData: CreateBodyConditionScoreDto,
  ): Promise<BodyConditionScore> {
    const cow = await this.findByIdAndUserId(cowId, userId);
    if (!cow) {
      throw new NotFoundException(
        'Cow not found or you do not have permission',
      );
    }

    const bcs = this.scores.create({
      ...bcsData,
      modelScore: bcsData.score,
      scoreSource: ScoreSource.MODEL,
      recordedAt: new Date(bcsData.recordedAt),
      cowId,
    });
    return await this.scores.save(bcs);
  }

  async syncBodyConditionScore(
    cowId: string,
    userId: string,
    bcsData: SyncBodyConditionScoreDto,
  ): Promise<{ bcs: BodyConditionScore; created: boolean }> {
    const cow = await this.findByIdAndUserId(cowId, userId);
    if (!cow) {
      throw new NotFoundException(
        'Cow not found or you do not have permission',
      );
    }

    // Try to find existing by id or clientId
    let existing: BodyConditionScore | null = null;

    if (bcsData.id) {
      existing = await this.scores.findOne({
        where: { id: bcsData.id },
        relations: ['cow'],
      });
    } else if (bcsData.clientId) {
      existing = await this.scores.findOne({
        where: { clientId: bcsData.clientId },
        relations: ['cow'],
      });
    }

    if (existing) {
      if (existing.cow.userId !== userId) {
        throw new ForbiddenException(
          'You do not have permission to edit this record',
        );
      }
      existing.recordedAt = bcsData.recordedAt
        ? new Date(bcsData.recordedAt)
        : existing.recordedAt;
      existing.observation = bcsData.observation ?? existing.observation;
      if (bcsData.location !== undefined) {
        existing.location = bcsData.location;
      }
      existing.cowId = cowId;
      existing.deleted = false;
      existing.syncAt = new Date();
      this.applySyncedProvenance(existing, bcsData, userId);
      Object.assign(
        existing,
        this.resolveSyncedImage(userId, bcsData, existing),
      );
      return { bcs: await this.scores.save(existing), created: false };
    }

    const modelScore = bcsData.modelScore ?? bcsData.score;
    if (!modelScore) {
      throw new BadRequestException('ModelScore o score es obligatorio');
    }
    if (
      bcsData.scoreSource === ScoreSource.PRODUCER_OVERRIDE &&
      !bcsData.modelScore
    ) {
      throw new BadRequestException(
        'ModelScore es obligatorio para sincronizar una corrección',
      );
    }
    if (bcsData.scoreSource === ScoreSource.PROFESSIONAL_RECOMMENDATION) {
      throw new BadRequestException(
        'Las sugerencias profesionales sólo pueden aplicarse desde su devolución',
      );
    }

    const image = this.resolveSyncedImage(userId, bcsData, null);
    const bcs = this.scores.create({
      id: bcsData.id,
      cowId,
      score: modelScore,
      modelScore,
      scoreSource: ScoreSource.MODEL,
      recordedAt: bcsData.recordedAt
        ? new Date(bcsData.recordedAt)
        : new Date(),
      observation: bcsData.observation,
      location: bcsData.location ?? null,
      deleted: false,
      syncAt: new Date(),
      imageUrl: image.imageUrl ?? null,
      imagePublicId: image.imagePublicId ?? null,
      clientId: bcsData.clientId ?? null,
    });
    this.applySyncedProvenance(bcs, bcsData, userId);
    return { bcs: await this.scores.save(bcs), created: true };
  }

  /**
   * Returns the image fields to persist. Values already stored are kept as-is
   * (legacy uploads); new references must live in the user's Cloudinary
   * folder, otherwise they are ignored so one bad item cannot block the batch.
   */
  private resolveSyncedImage(
    userId: string,
    data: SyncBodyConditionScoreDto,
    existing: BodyConditionScore | null,
  ): Pick<Partial<BodyConditionScore>, 'imageUrl' | 'imagePublicId'> {
    if (data.imageUrl === undefined && data.imagePublicId === undefined) {
      return {};
    }
    const imageUrl =
      data.imageUrl !== undefined
        ? data.imageUrl
        : (existing?.imageUrl ?? null);
    const imagePublicId =
      data.imagePublicId !== undefined
        ? data.imagePublicId
        : (existing?.imagePublicId ?? null);
    const unchanged =
      existing !== null &&
      imageUrl === existing.imageUrl &&
      imagePublicId === existing.imagePublicId;
    if (
      unchanged ||
      this.imagePolicy.isOwned(userId, { imageUrl, imagePublicId })
    ) {
      return { imageUrl, imagePublicId };
    }
    this.logger.warn(
      `Ignoring image reference outside the Cloudinary folder of user ${userId}`,
    );
    return {};
  }

  private applySyncedProvenance(
    bcs: BodyConditionScore,
    data: SyncBodyConditionScoreDto,
    userId: string,
  ): void {
    if (data.scoreSource === undefined) {
      return;
    }
    if (data.scoreSource === ScoreSource.MODEL) {
      revertToModelScore(bcs, new Date());
      return;
    }
    if (data.scoreSource === ScoreSource.PRODUCER_OVERRIDE) {
      const reason = data.overrideReason?.trim();
      if (!data.score || !reason) {
        throw new BadRequestException(
          'Score y motivo son obligatorios para una corrección',
        );
      }
      applyProducerOverride(bcs, {
        score: data.score,
        reason,
        userId,
        at: data.overriddenAt ? new Date(data.overriddenAt) : new Date(),
      });
      return;
    }

    const isUnchangedServerRecommendation =
      bcs.scoreSource === ScoreSource.PROFESSIONAL_RECOMMENDATION &&
      bcs.score === data.score &&
      bcs.appliedReviewId === data.appliedReviewId;
    if (!isUnchangedServerRecommendation) {
      throw new BadRequestException(
        'Las sugerencias profesionales sólo pueden aplicarse desde su devolución',
      );
    }
  }

  async findBcsHistory(
    cowId: string,
    userId: string,
  ): Promise<BodyConditionScore[]> {
    const cow = await this.findByIdAndUserId(cowId, userId);
    if (!cow) {
      throw new NotFoundException(
        'Cow not found or you do not have permission',
      );
    }

    return await this.scores.find({
      where: { cowId, deleted: false },
      order: { recordedAt: 'DESC' },
    });
  }

  async deleteBcs(bcsId: string, userId: string): Promise<void> {
    const bcs = await this.scores.findOne({
      where: { id: bcsId },
      relations: ['cow'],
    });

    if (!bcs) {
      throw new NotFoundException('Body condition score record not found');
    }

    if (bcs.cow.userId !== userId) {
      throw new ForbiddenException(
        'You do not have permission to delete this record',
      );
    }

    bcs.deleted = true;
    bcs.syncAt = new Date();
    await this.scores.save(bcs);
  }

  async overrideBcs(
    bcsId: string,
    userId: string,
    score: BcsScore,
    reason: string,
  ): Promise<BodyConditionScore> {
    const bcs = await this.findOwnedBcs(bcsId, userId);
    applyProducerOverride(bcs, { score, reason, userId, at: new Date() });
    return this.scores.save(bcs);
  }

  async revertBcsOverride(
    bcsId: string,
    userId: string,
  ): Promise<BodyConditionScore> {
    const bcs = await this.findOwnedBcs(bcsId, userId);
    revertToModelScore(bcs, new Date());
    return this.scores.save(bcs);
  }

  async applyProfessionalRecommendation(
    bcsId: string,
    producerId: string,
    score: BcsScore,
    reviewId: string,
  ): Promise<BodyConditionScore> {
    const bcs = await this.findOwnedBcs(bcsId, producerId);
    applyProfessionalScore(bcs, {
      score,
      producerId,
      reviewId,
      at: new Date(),
    });
    return this.scores.save(bcs);
  }

  private async findOwnedBcs(
    bcsId: string,
    userId: string,
  ): Promise<BodyConditionScore> {
    const bcs = await this.scores.findOne({
      where: { id: bcsId, deleted: false },
      relations: ['cow'],
    });
    if (!bcs || bcs.cow.userId !== userId) {
      throw new NotFoundException('Body condition score record not found');
    }
    return bcs;
  }

  async findOwnershipHistory(cowId: string): Promise<CowOwnershipHistory[]> {
    return await this.history.find({
      where: { cowId },
      order: { transferredAt: 'DESC' },
    });
  }
}
