import type { EntityManager } from 'typeorm';
import { User } from '../user.entity';
import { AccountRole } from '../account-role.enum';
import { ProfessionalVerificationRequest } from './professional-verification-request.entity';
import { ProfessionalVerificationStatus } from './professional-verification-status.enum';

export type ProfessionalVerificationDecision = 'approve' | 'reject';

export interface ProfessionalVerificationDecisionResult {
  email: string;
  decision: ProfessionalVerificationDecision;
  previousRole: AccountRole;
  role: AccountRole;
  licenseNumber: string;
}

export function parseDecisionArgs(argv: string[]): {
  email: string;
  decision: ProfessionalVerificationDecision;
} {
  const args = argv.filter((arg) => arg !== '--');
  const [rawEmail, rawDecision = 'approve'] = args;
  const email = rawEmail?.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new Error(
      'Usage: pnpm run professional:approve -- <email> [approve|reject]',
    );
  }
  if (rawDecision !== 'approve' && rawDecision !== 'reject') {
    throw new Error(`Invalid decision "${rawDecision}" (use approve|reject)`);
  }
  return { email, decision: rawDecision };
}

/**
 * Applies a manual decision to the user's pending verification request.
 * Must run inside a transaction: it locks both rows before writing.
 */
export async function applyProfessionalVerificationDecision(
  manager: EntityManager,
  email: string,
  decision: ProfessionalVerificationDecision,
  now: Date = new Date(),
): Promise<ProfessionalVerificationDecisionResult> {
  const user = await manager.findOne(User, {
    where: { email: email.trim().toLowerCase() },
    lock: { mode: 'pessimistic_write' },
  });
  if (!user) {
    throw new Error(`User not found: ${email}`);
  }
  const request = await manager.findOne(ProfessionalVerificationRequest, {
    where: { userId: user.id },
    lock: { mode: 'pessimistic_write' },
  });
  if (!request || request.status !== ProfessionalVerificationStatus.PENDING) {
    throw new Error(
      `No pending professional verification request for ${email}` +
        (request ? ` (current status: ${request.status})` : ''),
    );
  }

  const previousRole = user.role;
  request.status =
    decision === 'approve'
      ? ProfessionalVerificationStatus.APPROVED
      : ProfessionalVerificationStatus.REJECTED;
  request.reviewedAt = now;
  await manager.save(ProfessionalVerificationRequest, request);

  if (decision === 'approve') {
    // The JWT strategy reads the role from the database, so the new
    // permissions apply on the next request without re-login.
    await manager.update(
      User,
      { id: user.id },
      { role: request.requestedRole },
    );
  }

  return {
    email: user.email,
    decision,
    previousRole,
    role: decision === 'approve' ? request.requestedRole : previousRole,
    licenseNumber: request.licenseNumber,
  };
}
