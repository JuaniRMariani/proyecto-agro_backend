import { NotFoundException } from '@nestjs/common';
import { In, Not } from 'typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { User } from '../user.entity';
import { Cow } from '../../cow/cow.entity';
import { BodyConditionScore } from '../../cow/body-condition-score.entity';
import { ProfessionalAccess } from '../../professional-access/professional-access.entity';
import { ProfessionalReview } from '../../professional-reviews/professional-review.entity';
import type { ImageService } from '../../image/image.service';
import { AccountDeletionService } from './account-deletion.service';

describe('AccountDeletionService', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  let manager: {
    findOne: jest.Mock;
    find: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let imageService: { deleteUserImages: jest.Mock };
  let service: AccountDeletionService;
  let calls: string[];

  function setData(data: {
    cows: { id: string }[];
    scores: { id: string; imagePublicId: string | null }[];
    reviews: { id: string }[];
  }): void {
    manager.find.mockImplementation((entity: unknown) => {
      if (entity === Cow) return Promise.resolve(data.cows);
      if (entity === BodyConditionScore) return Promise.resolve(data.scores);
      if (entity === ProfessionalReview) return Promise.resolve(data.reviews);
      return Promise.resolve([]);
    });
  }

  beforeEach(() => {
    calls = [];
    const record =
      (op: string) =>
      (entity: { name: string }): Promise<void> => {
        calls.push(`${op}:${entity.name}`);
        return Promise.resolve();
      };
    manager = {
      findOne: jest
        .fn()
        .mockResolvedValue(Object.assign(new User(), { id: userId })),
      find: jest.fn(),
      update: jest.fn(record('update')),
      delete: jest.fn(record('delete')),
    };
    dataSource = {
      transaction: jest.fn((work: (m: EntityManager) => Promise<unknown>) =>
        work(manager as unknown as EntityManager),
      ),
    };
    imageService = { deleteUserImages: jest.fn().mockResolvedValue(undefined) };
    service = new AccountDeletionService(
      dataSource as unknown as DataSource,
      imageService as unknown as ImageService,
    );
  });

  it('deletes owned data, detaches links and anonymizes authored reviews in one transaction', async () => {
    setData({
      cows: [{ id: 'cow-1' }, { id: 'cow-2' }],
      scores: [
        { id: 's1', imagePublicId: `users/${userId}/analysis/a` },
        { id: 's2', imagePublicId: null },
      ],
      reviews: [{ id: 'r1' }],
    });

    await service.deleteAccount(userId);

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(manager.findOne).toHaveBeenCalledWith(User, {
      where: { id: userId },
      lock: { mode: 'pessimistic_write' },
    });
    expect(manager.update).toHaveBeenCalledWith(
      BodyConditionScore,
      { appliedReviewId: In(['r1']) },
      { appliedReviewId: null },
    );
    expect(manager.delete).toHaveBeenCalledWith(ProfessionalReview, {
      id: In(['r1']),
    });
    expect(manager.update).toHaveBeenCalledWith(
      ProfessionalReview,
      { authorProfessionalId: userId },
      { authorProfessionalId: null },
    );
    expect(manager.delete).toHaveBeenCalledWith(ProfessionalAccess, {
      producerId: userId,
    });
    expect(manager.delete).toHaveBeenCalledWith(ProfessionalAccess, {
      professionalId: userId,
    });
    expect(manager.update).toHaveBeenCalledWith(
      BodyConditionScore,
      { overriddenByUserId: userId, cowId: Not(In(['cow-1', 'cow-2'])) },
      { overriddenByUserId: null },
    );
    expect(manager.delete).toHaveBeenCalledWith(BodyConditionScore, {
      cowId: In(['cow-1', 'cow-2']),
    });
    expect(manager.delete).toHaveBeenCalledWith(Cow, {
      id: In(['cow-1', 'cow-2']),
    });
    // The user row goes last so no foreign key can reject it.
    expect(calls.at(-1)).toBe('delete:User');
    expect(calls.indexOf('delete:ProfessionalReview')).toBeLessThan(
      calls.indexOf('delete:Cow'),
    );
    expect(imageService.deleteUserImages).toHaveBeenCalledWith(userId, [
      `users/${userId}/analysis/a`,
    ]);
  });

  it('handles accounts without cows', async () => {
    setData({ cows: [], scores: [], reviews: [] });

    await service.deleteAccount(userId);

    expect(manager.find).not.toHaveBeenCalledWith(
      BodyConditionScore,
      expect.anything(),
    );
    expect(manager.find).toHaveBeenCalledWith(ProfessionalReview, {
      select: { id: true },
      where: [{ producerId: userId }],
    });
    expect(manager.delete).not.toHaveBeenCalledWith(Cow, expect.anything());
    expect(calls.at(-1)).toBe('delete:User');
    expect(imageService.deleteUserImages).toHaveBeenCalledWith(userId, []);
  });

  it('does not touch Cloudinary when the transaction fails', async () => {
    setData({ cows: [{ id: 'cow-1' }], scores: [], reviews: [] });
    manager.delete.mockRejectedValueOnce(new Error('db down'));

    await expect(service.deleteAccount(userId)).rejects.toThrow('db down');
    expect(imageService.deleteUserImages).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing account', async () => {
    manager.findOne.mockResolvedValue(null);
    await expect(service.deleteAccount(userId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(manager.delete).not.toHaveBeenCalled();
  });
});
