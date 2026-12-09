import type { EntityManager } from 'typeorm';
import { AccountRole } from '../account-role.enum';
import { User } from '../user.entity';
import { ProfessionalVerificationRequest } from './professional-verification-request.entity';
import { ProfessionalVerificationStatus } from './professional-verification-status.enum';
import {
  applyProfessionalVerificationDecision,
  parseDecisionArgs,
} from './professional-verification.decision';

describe('professional verification decision', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  let user: User;
  let request: ProfessionalVerificationRequest | null;
  let manager: {
    findOne: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };

  beforeEach(() => {
    user = Object.assign(new User(), {
      id: 'user-1',
      email: 'vet@example.com',
      role: AccountRole.PRODUCER,
    });
    request = Object.assign(new ProfessionalVerificationRequest(), {
      userId: 'user-1',
      requestedRole: AccountRole.VETERINARIAN,
      licenseNumber: 'MP-1',
      status: ProfessionalVerificationStatus.PENDING,
      reviewedAt: null,
    });
    manager = {
      findOne: jest.fn((entity: unknown) =>
        Promise.resolve(entity === User ? user : request),
      ),
      save: jest.fn(),
      update: jest.fn(),
    };
  });

  const run = (decision: 'approve' | 'reject', email = 'VET@example.com ') =>
    applyProfessionalVerificationDecision(
      manager as unknown as EntityManager,
      email,
      decision,
      now,
    );

  it('approves: marks the request and grants the requested role', async () => {
    const result = await run('approve');

    expect(manager.findOne).toHaveBeenCalledWith(User, {
      where: { email: 'vet@example.com' },
      lock: { mode: 'pessimistic_write' },
    });
    expect(request?.status).toBe(ProfessionalVerificationStatus.APPROVED);
    expect(request?.reviewedAt).toBe(now);
    expect(manager.update).toHaveBeenCalledWith(
      User,
      { id: 'user-1' },
      { role: AccountRole.VETERINARIAN },
    );
    expect(result).toMatchObject({
      previousRole: AccountRole.PRODUCER,
      role: AccountRole.VETERINARIAN,
    });
  });

  it('rejects: marks the request and keeps the role', async () => {
    const result = await run('reject');

    expect(request?.status).toBe(ProfessionalVerificationStatus.REJECTED);
    expect(manager.update).not.toHaveBeenCalled();
    expect(result.role).toBe(AccountRole.PRODUCER);
  });

  it('fails for unknown users', async () => {
    manager.findOne.mockResolvedValue(null);
    await expect(run('approve')).rejects.toThrow('User not found');
  });

  it('fails when there is no pending request', async () => {
    request = null;
    await expect(run('approve')).rejects.toThrow('No pending');
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('does not re-decide an already reviewed request', async () => {
    request!.status = ProfessionalVerificationStatus.APPROVED;
    await expect(run('reject')).rejects.toThrow('current status: approved');
    expect(manager.save).not.toHaveBeenCalled();
  });

  describe('parseDecisionArgs', () => {
    it('defaults to approve and ignores the pnpm separator', () => {
      expect(parseDecisionArgs(['--', 'A@B.com'])).toEqual({
        email: 'a@b.com',
        decision: 'approve',
      });
    });

    it('accepts reject', () => {
      expect(parseDecisionArgs(['a@b.com', 'reject']).decision).toBe('reject');
    });

    it.each([[[]], [['nope']], [['a@b.com', 'maybe']]])(
      'rejects invalid args %j',
      (args) => {
        expect(() => parseDecisionArgs(args)).toThrow();
      },
    );
  });
});
