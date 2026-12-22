import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { AuthenticatedRequest } from '../../common/auth/authenticated-request.interface';
import { AccountRole } from './account-role.enum';
import { UserController } from './user.controller';
import { UserService } from './user.service';
import { UserDataExportService } from './data-export/user-data-export.service';
import { AccountDeletionService } from './account-deletion/account-deletion.service';
import { ProfessionalVerificationService } from './professional-verification/professional-verification.service';

type UserControllerService = Pick<
  UserService,
  'getUserById' | 'getAdminFlag' | 'updateUser'
>;

describe('UserController', () => {
  let controller: UserController;
  let userService: jest.Mocked<UserControllerService>;
  let accountDeletionService: jest.Mocked<
    Pick<AccountDeletionService, 'deleteAccount'>
  >;
  let verificationService: jest.Mocked<
    Pick<ProfessionalVerificationService, 'getStatus' | 'submit'>
  >;

  const request: AuthenticatedRequest = {
    user: {
      userId: '11111111-1111-4111-8111-111111111111',
      email: 'producer@example.com',
      role: AccountRole.PRODUCER,
    },
    headers: {},
  };

  beforeEach(async () => {
    userService = {
      getUserById: jest.fn(),
      getAdminFlag: jest.fn().mockResolvedValue({}),
      updateUser: jest.fn(),
    };
    accountDeletionService = { deleteAccount: jest.fn() };
    verificationService = {
      getStatus: jest.fn().mockResolvedValue({ status: 'none' }),
      submit: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserController],
      providers: [
        { provide: UserService, useValue: userService },
        { provide: AccountDeletionService, useValue: accountDeletionService },
        { provide: UserDataExportService, useValue: {} },
        {
          provide: ProfessionalVerificationService,
          useValue: verificationService,
        },
      ],
    }).compile();

    controller = module.get<UserController>(UserController);
  });

  it('returns only the authenticated profile', async () => {
    const profile = {
      id: request.user.userId,
      fullName: 'Productor',
      email: request.user.email,
      role: AccountRole.PRODUCER,
    };
    userService.getUserById.mockResolvedValue(profile);

    await expect(controller.getProfile(request)).resolves.toEqual({
      ...profile,
      professionalVerification: { status: 'none' },
    });
    await expect(controller.getMe(request)).resolves.toEqual({
      ...profile,
      professionalVerification: { status: 'none' },
    });
    expect(userService.getUserById).toHaveBeenCalledWith(request.user.userId);
  });

  it('submits professional verification for the authenticated user', async () => {
    verificationService.submit.mockResolvedValue({
      status: 'pending',
      role: AccountRole.VETERINARIAN,
    });
    const body = {
      role: AccountRole.VETERINARIAN as const,
      licenseNumber: 'MP-1',
    };

    await expect(
      controller.requestProfessionalVerification(request, body),
    ).resolves.toEqual({ status: 'pending', role: AccountRole.VETERINARIAN });
    expect(verificationService.submit).toHaveBeenCalledWith(
      request.user.userId,
      body,
    );
  });

  it('keeps the legacy id route restricted to self', async () => {
    userService.getUserById.mockResolvedValue(null);

    await controller.getUserById(request.user.userId, request);

    expect(userService.getUserById).toHaveBeenCalledWith(request.user.userId);
  });

  it('does not expose another user through the legacy id route', () => {
    expect(() =>
      controller.getUserById('22222222-2222-4222-8222-222222222222', request),
    ).toThrow(NotFoundException);
  });

  it('updates only the authenticated user', async () => {
    userService.updateUser.mockResolvedValue(null);

    await controller.updateUser(request, { fullName: 'Actualizado' });

    expect(userService.updateUser).toHaveBeenCalledWith(request.user.userId, {
      fullName: 'Actualizado',
    });
  });

  it('deletes only the authenticated account', async () => {
    await controller.deleteMe(request);

    expect(accountDeletionService.deleteAccount).toHaveBeenCalledWith(
      request.user.userId,
    );
  });
});
