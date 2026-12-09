import { ConflictException, BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CowService } from './cow.service';
import { ICowRepository } from './infra/cow.repository';
import { Cow } from './cow.entity';
import { BodyConditionScore } from './body-condition-score.entity';

function makeCow(partial: Partial<Cow> = {}): Cow {
  return Object.assign(new Cow(), {
    id: 'cow-1',
    userId: 'user-1',
    tagNumber: '123',
    weight: 100,
    deleted: false,
    syncAt: null,
    location: null,
    bodyConditionScores: [],
    ownershipHistory: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...partial,
  });
}

describe('CowService', () => {
  let service: CowService;
  let cowRepository: jest.Mocked<ICowRepository>;

  beforeEach(async () => {
    cowRepository = {
      runInTransaction: jest.fn(
        <T>(work: (repo: ICowRepository) => Promise<T>) => work(cowRepository),
      ) as jest.Mocked<ICowRepository>['runInTransaction'],
      lockUserSync: jest.fn().mockResolvedValue(undefined),
      findAll: jest.fn(),
      findAllByUserId: jest.fn(),
      findById: jest.fn(),
      findByIdAndUserId: jest.fn(),
      findByIdWithBcs: jest.fn(),
      findByTagNumber: jest.fn(),
      findByTagNumberIncludingDeleted: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      addBodyConditionScore: jest.fn(),
      syncBodyConditionScore: jest.fn(),
      findBcsHistory: jest.fn(),
      deleteBcs: jest.fn(),
      overrideBcs: jest.fn(),
      revertBcsOverride: jest.fn(),
      applyProfessionalRecommendation: jest.fn(),
      findOwnershipHistory: jest.fn(),
    };
    cowRepository.findAllByUserId.mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CowService,
        { provide: 'ICowRepository', useValue: cowRepository },
      ],
    }).compile();

    service = module.get<CowService>(CowService);
  });

  it('throws conflict when creating a cow with existing non-deleted tag number', async () => {
    cowRepository.findByTagNumberIncludingDeleted.mockResolvedValue(makeCow());
    await expect(
      service.createCow({ tagNumber: '123', weight: 100 }, 'user-1'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('restores deleted cow when creating with same tag number', async () => {
    cowRepository.findByTagNumberIncludingDeleted.mockResolvedValue(
      makeCow({ deleted: true }),
    );
    cowRepository.update.mockResolvedValue(makeCow({ weight: 150 }));

    const result = await service.createCow(
      { tagNumber: '123', weight: 150 },
      'user-1',
    );

    expect(cowRepository.update.mock.calls).toHaveLength(1);
    const updateData = cowRepository.update.mock.calls[0][2];
    expect(updateData).toMatchObject({
      deleted: false,
      weight: 150,
      breed: undefined,
    });
    expect(updateData.syncAt).toBeInstanceOf(Date);
    expect(result.id).toBe('cow-1');
  });

  it('creates new cow when tag number does not exist', async () => {
    cowRepository.findByTagNumberIncludingDeleted.mockResolvedValue(null);
    cowRepository.create.mockResolvedValue(makeCow({ id: 'cow-new' }));

    const result = await service.createCow(
      { tagNumber: '123', weight: 100 },
      'user-1',
    );

    expect(cowRepository.create.mock.calls).toHaveLength(1);
    expect(result.id).toBe('cow-new');
  });

  it('synchronizes cows: deletes when marked deleted', async () => {
    cowRepository.findByTagNumberIncludingDeleted.mockResolvedValue(makeCow());

    const result = await service.synchronize('user-1', {
      cows: [{ tagNumber: '123', deleted: true }],
      scores: [],
    });

    expect(cowRepository.delete.mock.calls).toContainEqual(['cow-1', 'user-1']);
    expect(result.cows.deleted).toBe(1);
    expect(result.data).toEqual([]);
  });

  it('synchronizes cows: skips older updates', async () => {
    cowRepository.findByTagNumberIncludingDeleted.mockResolvedValue(
      makeCow({ updatedAt: new Date(2000) }),
    );

    const result = await service.synchronize('user-1', {
      cows: [{ tagNumber: '123', updatedAt: 1000 }],
      scores: [],
    });

    expect(cowRepository.update.mock.calls).toHaveLength(0);
    expect(result.cows.skipped).toBe(1);
  });

  it('synchronizes cows: creates when not found', async () => {
    cowRepository.findByTagNumberIncludingDeleted.mockResolvedValue(null);
    const result = await service.synchronize('user-1', {
      cows: [{ tagNumber: '123', weight: 200 }],
      scores: [],
    });

    expect(cowRepository.create.mock.calls).toHaveLength(1);
    expect(result.cows.created).toBe(1);
  });

  it('synchronizes scores: deletes when marked deleted with id', async () => {
    const result = await service.synchronize('user-1', {
      cows: [],
      scores: [{ id: 'bcs-1', cowTagNumber: '123', deleted: true }],
    });

    expect(cowRepository.deleteBcs.mock.calls).toContainEqual([
      'bcs-1',
      'user-1',
    ]);
    expect(result.scores.deleted).toBe(1);
  });

  it('synchronizes scores: throws when required fields missing', async () => {
    await expect(
      service.synchronize('user-1', {
        cows: [],
        scores: [{ cowTagNumber: '123' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('synchronizes scores: creates or updates for existing cow', async () => {
    cowRepository.findByTagNumber.mockResolvedValue(makeCow());
    const syncedBcs = new BodyConditionScore();
    syncedBcs.id = 'bcs-1';
    cowRepository.syncBodyConditionScore.mockResolvedValue({
      bcs: syncedBcs,
      created: true,
    });

    const result = await service.synchronize('user-1', {
      cows: [],
      scores: [
        {
          cowTagNumber: '123',
          score: '3.0-3.7',
          recordedAt: 1000,
        },
      ],
    });

    expect(cowRepository.syncBodyConditionScore.mock.calls).toHaveLength(1);
    expect(result.scores.created).toBe(1);
  });

  it('synchronizes cows: updates when newer timestamp', async () => {
    cowRepository.findByTagNumberIncludingDeleted.mockResolvedValue(
      makeCow({ updatedAt: new Date(1000) }),
    );

    const result = await service.synchronize('user-1', {
      cows: [{ tagNumber: '123', updatedAt: 2000, weight: 300 }],
      scores: [],
    });

    expect(cowRepository.update.mock.calls).toHaveLength(1);
    expect(result.cows.updated).toBe(1);
  });

  it('synchronizes cows: persists location on create and update', async () => {
    cowRepository.findByTagNumberIncludingDeleted.mockResolvedValueOnce(null);
    await service.synchronize('user-1', {
      cows: [{ tagNumber: '123', location: 'Salta' }],
      scores: [],
    });
    expect(cowRepository.create.mock.calls[0][0]).toMatchObject({
      location: 'Salta',
    });

    cowRepository.findByTagNumberIncludingDeleted.mockResolvedValueOnce(
      makeCow({ updatedAt: new Date(1000) }),
    );
    await service.synchronize('user-1', {
      cows: [{ tagNumber: '123', updatedAt: 2000, location: 'Jujuy' }],
      scores: [],
    });
    expect(cowRepository.update.mock.calls[0][2]).toMatchObject({
      location: 'Jujuy',
    });
  });

  it('synchronizes inside one transaction and propagates failures', async () => {
    cowRepository.findByTagNumberIncludingDeleted.mockResolvedValue(null);
    cowRepository.create
      .mockResolvedValueOnce(makeCow())
      .mockRejectedValueOnce(new Error('boom'));

    await expect(
      service.synchronize('user-1', {
        cows: [{ tagNumber: '1' }, { tagNumber: '2' }],
        scores: [],
      }),
    ).rejects.toThrow();
    expect(cowRepository.runInTransaction.mock.calls).toHaveLength(1);
    expect(cowRepository.lockUserSync.mock.calls).toEqual([['user-1']]);
  });

  it('looks tags up scoped to the caller so other accounts stay invisible', async () => {
    cowRepository.findByTagNumber.mockResolvedValue(null);
    await expect(
      service.getCowByTagNumber('123', 'user-1'),
    ).rejects.toMatchObject({ message: 'Cow not found' });
    expect(cowRepository.findByTagNumber.mock.calls).toEqual([
      ['123', 'user-1'],
    ]);
  });

  it('synchronizes scores: skips when cow not found', async () => {
    cowRepository.findByTagNumber.mockResolvedValue(null);

    const result = await service.synchronize('user-1', {
      cows: [],
      scores: [{ cowTagNumber: 'missing', score: '2.2-2.9', recordedAt: 1000 }],
    });

    expect(result.scores.skipped).toBe(1);
  });

  it('synchronizes scores: skips delete without id', async () => {
    const result = await service.synchronize('user-1', {
      cows: [],
      scores: [{ cowTagNumber: '123', deleted: true }],
    });

    expect(result.scores.skipped).toBe(1);
  });
});
