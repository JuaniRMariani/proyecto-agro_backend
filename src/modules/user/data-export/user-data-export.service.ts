import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { BodyConditionScore } from '../../cow/body-condition-score.entity';
import { CowOwnershipHistory } from '../../cow/cow-ownership-history.entity';
import { CowTransferRequest } from '../../cow/cow-transfer-request.entity';
import { Cow } from '../../cow/cow.entity';
import { ProfessionalAccess } from '../../professional-access/professional-access.entity';
import { ProfessionalReview } from '../../professional-reviews/professional-review.entity';
import { ProfessionalVerificationRequest } from '../professional-verification/professional-verification-request.entity';
import { User } from '../user.entity';

export const USER_DATA_EXPORT_VERSION = 1;

type Side = 'self' | 'other' | null;

export interface UserDataExport {
  exportVersion: number;
  exportedAt: string;
  profile: {
    id: string;
    fullName: string;
    email: string;
    role: string;
    createdAt: Date;
    updatedAt: Date;
  };
  professionalVerification: {
    requestedRole: string;
    licenseNumber: string;
    notes: string | null;
    status: string;
    reviewedAt: Date | null;
    createdAt: Date;
  } | null;
  cows: Array<{
    id: string;
    tagNumber: string;
    breed: string | null;
    weight: number | null;
    location: string | null;
    deleted: boolean;
    createdAt: Date;
    updatedAt: Date;
    scores: Array<{
      id: string;
      score: string;
      modelScore: string;
      scoreSource: string;
      overrideReason: string | null;
      overriddenAt: Date | null;
      overriddenBySelf: boolean;
      appliedReviewId: string | null;
      recordedAt: Date;
      observation: string | null;
      location: string | null;
      imageUrl: string | null;
      deleted: boolean;
      createdAt: Date;
    }>;
    ownershipHistory: Array<{
      transferredAt: Date;
      from: Side;
      to: Side;
      reason: string | null;
    }>;
  }>;
  transfers: Array<{
    id: string;
    cowId: string;
    direction: 'sent' | 'received';
    status: string;
    reason: string | null;
    createdAt: Date;
    respondedAt: Date | null;
  }>;
  professionalLinks: Array<{
    id: string;
    asRole: 'producer' | 'professional';
    counterpart: { id: string; fullName: string } | null;
    status: string;
    createdAt: Date;
    respondedAt: Date | null;
    revokedAt: Date | null;
  }>;
  reviews: {
    received: ReviewExport[];
    written: ReviewExport[];
  };
}

interface ReviewExport {
  id: string;
  cowId: string;
  scoreId: string;
  title: string;
  assessment: string;
  recommendations: string;
  suggestedScore: string | null;
  referenceLinks: string[];
  exampleImageUrls: string[];
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Builds a self-service copy of everything the account owns. Password hashes,
 * session state and other users' private data (emails, their herds) are never
 * included: counterparts appear only by id and display name.
 */
@Injectable()
export class UserDataExportService {
  constructor(private readonly dataSource: DataSource) {}

  /** One consistent snapshot, even while the mobile app keeps syncing. */
  export(userId: string): Promise<UserDataExport> {
    return this.dataSource.transaction('REPEATABLE READ', (manager) =>
      this.collect(manager, userId),
    );
  }

  private async collect(
    manager: EntityManager,
    userId: string,
  ): Promise<UserDataExport> {
    const user = await manager.findOneBy(User, { id: userId });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const [verification, cows] = await Promise.all([
      manager.findOneBy(ProfessionalVerificationRequest, { userId }),
      manager.find(Cow, { where: { userId }, order: { createdAt: 'ASC' } }),
    ]);
    const cowIds = cows.map((cow) => cow.id);
    const noScores: BodyConditionScore[] = [];
    const noHistory: CowOwnershipHistory[] = [];
    const [scores, history, transfers, links, reviews] = await Promise.all([
      cowIds.length
        ? manager.find(BodyConditionScore, {
            where: { cowId: In(cowIds) },
            order: { recordedAt: 'ASC' },
          })
        : noScores,
      cowIds.length
        ? manager.find(CowOwnershipHistory, {
            where: { cowId: In(cowIds) },
            order: { transferredAt: 'ASC' },
          })
        : noHistory,
      manager.find(CowTransferRequest, {
        where: [{ fromUserId: userId }, { toUserId: userId }],
        order: { createdAt: 'ASC' },
      }),
      manager.find(ProfessionalAccess, {
        where: [{ producerId: userId }, { professionalId: userId }],
        relations: { producer: true, professional: true },
        order: { createdAt: 'ASC' },
      }),
      manager.find(ProfessionalReview, {
        where: [{ producerId: userId }, { authorProfessionalId: userId }],
        order: { createdAt: 'ASC' },
      }),
    ]);

    const sideOf = (id: string | null): Side =>
      id === null ? null : id === userId ? 'self' : 'other';

    return {
      exportVersion: USER_DATA_EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      profile: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      professionalVerification: verification
        ? {
            requestedRole: verification.requestedRole,
            licenseNumber: verification.licenseNumber,
            notes: verification.notes,
            status: verification.status,
            reviewedAt: verification.reviewedAt,
            createdAt: verification.createdAt,
          }
        : null,
      cows: cows.map((cow) => ({
        id: cow.id,
        tagNumber: cow.tagNumber,
        breed: cow.breed ?? null,
        weight: cow.weight === null ? null : Number(cow.weight),
        location: cow.location,
        deleted: cow.deleted,
        createdAt: cow.createdAt,
        updatedAt: cow.updatedAt,
        scores: scores
          .filter((score) => score.cowId === cow.id)
          .map((score) => ({
            id: score.id,
            score: score.score,
            modelScore: score.modelScore,
            scoreSource: score.scoreSource,
            overrideReason: score.overrideReason,
            overriddenAt: score.overriddenAt,
            overriddenBySelf: score.overriddenByUserId === userId,
            appliedReviewId: score.appliedReviewId,
            recordedAt: score.recordedAt,
            observation: score.observation ?? null,
            location: score.location,
            imageUrl: score.imageUrl,
            deleted: score.deleted,
            createdAt: score.createdAt,
          })),
        ownershipHistory: history
          .filter((entry) => entry.cowId === cow.id)
          .map((entry) => ({
            transferredAt: entry.transferredAt,
            from: sideOf(entry.previousUserId),
            to: sideOf(entry.newUserId),
            reason: entry.reason,
          })),
      })),
      transfers: transfers.map((transfer) => ({
        id: transfer.id,
        cowId: transfer.cowId,
        direction: transfer.fromUserId === userId ? 'sent' : 'received',
        status: transfer.status,
        reason: transfer.reason,
        createdAt: transfer.createdAt,
        respondedAt: transfer.respondedAt,
      })),
      professionalLinks: links.map((link) => {
        const asProducer = link.producerId === userId;
        const other = asProducer ? link.professional : link.producer;
        return {
          id: link.id,
          asRole: asProducer ? 'producer' : 'professional',
          counterpart: other
            ? { id: other.id, fullName: other.fullName }
            : null,
          status: link.status,
          createdAt: link.createdAt,
          respondedAt: link.respondedAt,
          revokedAt: link.revokedAt,
        };
      }),
      reviews: {
        received: reviews
          .filter((review) => review.producerId === userId)
          .map(toReviewExport),
        written: reviews
          .filter((review) => review.authorProfessionalId === userId)
          .map(toReviewExport),
      },
    };
  }
}

function toReviewExport(review: ProfessionalReview): ReviewExport {
  return {
    id: review.id,
    cowId: review.cowId,
    scoreId: review.scoreId,
    title: review.title,
    assessment: review.assessment,
    recommendations: review.recommendations,
    suggestedScore: review.suggestedScore,
    referenceLinks: review.referenceLinks,
    exampleImageUrls: review.exampleImageUrls,
    status: review.status,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}
