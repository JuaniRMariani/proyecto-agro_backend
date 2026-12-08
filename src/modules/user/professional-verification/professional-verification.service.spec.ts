import { ConflictException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { AccountRole } from '../account-role.enum';
import { User } from '../user.entity';
import { ProfessionalVerificationRequest } from './professional-verification-request.entity';
import { ProfessionalVerificationService } from './professional-verification.service';
import { ProfessionalVerificationStatus } from './professional-verification-status.enum';

describe('ProfessionalVerificationService', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  let requests: {
    findOneBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let users: { findOneBy: jest.Mock };
  let service: ProfessionalVerificationService;

  beforeEach(() => {
    requests = {
      findOneBy: jest.fn().mockResolvedValue(null),
      create: jest.fn((data: Partial<ProfessionalVerificationRequest>) =>
        Object.assign(new ProfessionalVerificationRequest(), data),
      ),
      save: jest.fn((r: ProfessionalVerificationRequest) => Promise.resolve(r)),
    };
    users = {
      findOneBy: jest
        .fn()
        .mockResolvedValue(
          Object.assign(new User(), { id: userId, role: AccountRole.PRODUCER }),
        ),
    };
    service = new ProfessionalVerificationService(
      requests as unknown as Repository<ProfessionalVerificationRequest>,
      users as unknown as Repository<User>,
    );
  });

  it('stores a pending request for a producer', async () => {
    await expect(
      service.submit(userId, {
        role: AccountRole.VETERINARIAN,
        licenseNumber: 'MP-1',
        notes: '',
      }),
    ).resolves.toEqual({ status: 'pending', role: AccountRole.VETERINARIAN });
    expect(requests.save).toHaveBeenCalledWith(
      expect.objectContaining({
        userId,
        requestedRole: AccountRole.VETERINARIAN,
        licenseNumber: 'MP-1',
        notes: null,
        status: ProfessionalVerificationStatus.PENDING,
      }),
    );
  });

  it('lets a rejected request be resubmitted', async () => {
    const previous = Object.assign(new ProfessionalVerificationRequest(), {
      userId,
      status: ProfessionalVerificationStatus.REJECTED,
      reviewedAt: new Date(),
    });
    requests.findOneBy.mockResolvedValue(previous);

    await service.submit(userId, {
      role: AccountRole.PROFESSIONAL,
      licenseNumber: 'MP-2',
    });

    expect(previous.status).toBe(ProfessionalVerificationStatus.PENDING);
    expect(previous.reviewedAt).toBeNull();
    expect(previous.requestedRole).toBe(AccountRole.PROFESSIONAL);
  });

  it('rejects users that already have a professional role', async () => {
    users.findOneBy.mockResolvedValue(
      Object.assign(new User(), { id: userId, role: AccountRole.PROFESSIONAL }),
    );
    await expect(
      service.submit(userId, {
        role: AccountRole.VETERINARIAN,
        licenseNumber: 'MP-1',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it.each([
    [null, AccountRole.PRODUCER, { status: 'none' }],
    [
      null,
      AccountRole.VETERINARIAN,
      { status: 'approved', role: AccountRole.VETERINARIAN },
    ],
    [
      {
        status: ProfessionalVerificationStatus.PENDING,
        requestedRole: AccountRole.PROFESSIONAL,
      },
      AccountRole.PRODUCER,
      { status: 'pending', role: AccountRole.PROFESSIONAL },
    ],
  ])(
    'reports status for request %j and role %s',
    async (req, role, expected) => {
      requests.findOneBy.mockResolvedValue(req);
      await expect(service.getStatus({ id: userId, role })).resolves.toEqual(
        expected,
      );
    },
  );
});
