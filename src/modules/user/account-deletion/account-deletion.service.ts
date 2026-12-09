import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { User } from '../user.entity';
import { Cow } from '../../cow/cow.entity';
import { BodyConditionScore } from '../../cow/body-condition-score.entity';
import { ProfessionalAccess } from '../../professional-access/professional-access.entity';
import { ProfessionalReview } from '../../professional-reviews/professional-review.entity';
import { RefreshToken } from '../../auth/session/refresh-token.entity';
import { ImageService } from '../../image/image.service';

@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly imageService: ImageService,
  ) {}

  /**
   * Deletes the account and the producer data it owns. Links and reviews that
   * belong to other users are detached instead of blocking the deletion.
   * Cloudinary cleanup runs after commit and is best effort.
   */
  async deleteAccount(userId: string): Promise<void> {
    const imagePublicIds = await this.dataSource.transaction((manager) =>
      this.deleteInTransaction(manager, userId),
    );
    await this.imageService.deleteUserImages(userId, imagePublicIds);
  }

  private async deleteInTransaction(
    manager: EntityManager,
    userId: string,
  ): Promise<string[]> {
    const user = await manager.findOne(User, {
      where: { id: userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const cows = await manager.find(Cow, {
      select: { id: true },
      where: { userId },
    });
    const cowIds = cows.map((cow) => cow.id);
    const scores = cowIds.length
      ? await manager.find(BodyConditionScore, {
          select: { id: true, imagePublicId: true },
          where: { cowId: In(cowIds) },
        })
      : [];

    // Reviews about this producer or their cows go away with the data.
    const reviewWhere = [{ producerId: userId }];
    const ownedReviews = await manager.find(ProfessionalReview, {
      select: { id: true },
      where: cowIds.length
        ? [...reviewWhere, { cowId: In(cowIds) }]
        : reviewWhere,
    });
    const ownedReviewIds = ownedReviews.map((review) => review.id);
    if (ownedReviewIds.length) {
      await manager.update(
        BodyConditionScore,
        { appliedReviewId: In(ownedReviewIds) },
        { appliedReviewId: null },
      );
      await manager.delete(ProfessionalReview, { id: In(ownedReviewIds) });
    }

    // Reviews this professional wrote for others are kept but anonymized.
    await manager.update(
      ProfessionalReview,
      { authorProfessionalId: userId },
      { authorProfessionalId: null },
    );

    await manager.delete(ProfessionalAccess, { producerId: userId });
    await manager.delete(ProfessionalAccess, { professionalId: userId });

    // Overrides recorded on cows later transferred to someone else.
    await manager.update(
      BodyConditionScore,
      {
        overriddenByUserId: userId,
        ...(cowIds.length ? { cowId: Not(In(cowIds)) } : {}),
      },
      { overriddenByUserId: null },
    );

    if (cowIds.length) {
      await manager.delete(BodyConditionScore, { cowId: In(cowIds) });
      await manager.delete(Cow, { id: In(cowIds) });
    }
    await manager.delete(RefreshToken, { userId });
    await manager.delete(User, { id: userId });

    this.logger.log(
      `Deleted account ${userId}: ${cowIds.length} cows, ${scores.length} scores, ${ownedReviewIds.length} reviews`,
    );
    return scores
      .map((score) => score.imagePublicId)
      .filter((id): id is string => Boolean(id));
  }
}
