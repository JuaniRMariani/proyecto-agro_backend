import { Cow } from '../cow.entity';
import { BodyConditionScore } from '../body-condition-score.entity';
import { CowOwnershipHistory } from '../cow-ownership-history.entity';
import { CreateCowDto } from '../dto/create-cow.dto';
import { UpdateCowDto } from '../dto/update-cow.dto';
import { CreateBodyConditionScoreDto } from '../dto/create-body-condition-score.dto';
import { SyncBodyConditionScoreDto } from '../dto/synchronize.dto';
import { BcsScore } from '../bcs-score.constants';

export type CowUpdateData = Partial<UpdateCowDto> & {
  deleted?: boolean;
  syncAt?: Date | null;
};

export interface ICowRepository {
  /** Commits everything `work` does together, or nothing if it throws. */
  runInTransaction<T>(work: (repo: ICowRepository) => Promise<T>): Promise<T>;
  lockUserSync(userId: string): Promise<void>;
  findAll(): Promise<Cow[]>;
  findAllByUserId(userId: string): Promise<Cow[]>;
  findById(id: string): Promise<Cow | null>;
  findByIdAndUserId(id: string, userId: string): Promise<Cow | null>;
  findByIdWithBcs(id: string): Promise<Cow | null>;
  /** Tags are unique per owner, so lookups are always scoped to one user. */
  findByTagNumber(tagNumber: string, userId: string): Promise<Cow | null>;
  findByTagNumberIncludingDeleted(
    tagNumber: string,
    userId: string,
  ): Promise<Cow | null>;
  create(cow: CreateCowDto, userId: string): Promise<Cow>;
  update(id: string, userId: string, cow: CowUpdateData): Promise<Cow>;
  delete(id: string, userId: string): Promise<void>;
  addBodyConditionScore(
    cowId: string,
    userId: string,
    bcs: CreateBodyConditionScoreDto,
  ): Promise<BodyConditionScore>;
  syncBodyConditionScore(
    cowId: string,
    userId: string,
    bcs: SyncBodyConditionScoreDto,
  ): Promise<{ bcs: BodyConditionScore; created: boolean }>;
  findBcsHistory(cowId: string, userId: string): Promise<BodyConditionScore[]>;
  deleteBcs(bcsId: string, userId: string): Promise<void>;
  overrideBcs(
    bcsId: string,
    userId: string,
    score: BcsScore,
    reason: string,
  ): Promise<BodyConditionScore>;
  revertBcsOverride(bcsId: string, userId: string): Promise<BodyConditionScore>;
  applyProfessionalRecommendation(
    bcsId: string,
    producerId: string,
    score: BcsScore,
    reviewId: string,
  ): Promise<BodyConditionScore>;
  findOwnershipHistory(cowId: string): Promise<CowOwnershipHistory[]>;
}
