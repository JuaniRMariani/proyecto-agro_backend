import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import { ImageService } from './image.service';
import { BodyConditionScore } from '../cow/body-condition-score.entity';

const config: Record<string, string> = {
  CLOUDINARY_CLOUD_NAME: 'test-cloud',
  CLOUDINARY_API_KEY: 'test-key',
  CLOUDINARY_API_SECRET: 'test-secret',
};

describe('ImageService', () => {
  let service: ImageService;
  const mockConfigService = { get: jest.fn((key: string) => config[key]) };
  const mockBcsRepository = { findOne: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImageService,
        { provide: ConfigService, useValue: mockConfigService },
        {
          provide: getRepositoryToken(BodyConditionScore),
          useValue: mockBcsRepository,
        },
      ],
    }).compile();
    service = module.get<ImageService>(ImageService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it('fails fast when Cloudinary credentials are missing', () => {
    const emptyConfig = { get: jest.fn() } as unknown as ConfigService;
    expect(
      () => new ImageService(emptyConfig, mockBcsRepository as never),
    ).toThrow('CLOUDINARY_CLOUD_NAME');
  });

  describe('generateUploadSignature', () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const scoreId = '73583dc2-e179-4931-b495-1f85c1382152';
    const mockBcs = { id: scoreId, cow: { id: 'cow-123', userId } };

    it('namespaces the upload under the authenticated user folder', async () => {
      mockBcsRepository.findOne.mockResolvedValue(mockBcs);

      const result = await service.generateUploadSignature(userId, scoreId);

      expect(result.folder).toBe(`users/${userId}/analysis`);
      expect(result.publicId).toBe(`analysis_${scoreId}`);
      expect(result.apiKey).toBe('test-key');
      expect(result.cloudName).toBe('test-cloud');
      expect(result.uploadUrl).toBe(
        'https://api.cloudinary.com/v1_1/test-cloud/image/upload',
      );
    });

    it('signs overwrite=false and the allowed formats', async () => {
      const clientId = '9a0e8f4b-3c5d-4e6f-8a7b-1c2d3e4f5a6b';

      const result = await service.generateUploadSignature(
        userId,
        undefined,
        clientId,
      );

      expect(result.uploadParams).toEqual({
        allowed_formats: 'jpg,jpeg,png,webp',
        folder: `users/${userId}/analysis`,
        overwrite: 'false',
        public_id: `analysis_${clientId}`,
        timestamp: String(result.timestamp),
      });
      expect(result.overwrite).toBe(false);
      expect(result.allowedFormats).toBe('jpg,jpeg,png,webp');
      expect(result.maxFileSizeBytes).toBe(10 * 1024 * 1024);
      expect(result.signature).toBe(
        cloudinary.utils.api_sign_request(result.uploadParams, 'test-secret'),
      );
      expect(mockBcsRepository.findOne).not.toHaveBeenCalled();
    });

    it('produces a different folder for a different user', async () => {
      const clientId = '9a0e8f4b-3c5d-4e6f-8a7b-1c2d3e4f5a6b';
      const other = '22222222-2222-4222-8222-222222222222';

      const a = await service.generateUploadSignature(
        userId,
        undefined,
        clientId,
      );
      const b = await service.generateUploadSignature(
        other,
        undefined,
        clientId,
      );

      expect(a.folder).not.toBe(b.folder);
      expect(a.signature).not.toBe(b.signature);
    });

    it('requires scoreId or clientId', async () => {
      await expect(service.generateUploadSignature(userId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('hides missing scores', async () => {
      mockBcsRepository.findOne.mockResolvedValue(null);
      await expect(
        service.generateUploadSignature(userId, scoreId),
      ).rejects.toThrow(NotFoundException);
    });

    it('hides scores owned by another user', async () => {
      mockBcsRepository.findOne.mockResolvedValue(mockBcs);
      await expect(
        service.generateUploadSignature(
          '22222222-2222-4222-8222-222222222222',
          scoreId,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('deleteUserImages', () => {
    it('deletes known images and the user folder', async () => {
      const deleteResources = jest
        .spyOn(cloudinary.api, 'delete_resources')
        .mockResolvedValue({} as never);
      const deleteByPrefix = jest
        .spyOn(cloudinary.api, 'delete_resources_by_prefix')
        .mockResolvedValue({} as never);

      await service.deleteUserImages('user-1', ['a', 'a', 'b']);

      expect(deleteResources).toHaveBeenCalledWith(['a', 'b']);
      expect(deleteByPrefix).toHaveBeenCalledWith('users/user-1/analysis/');
    });

    it('never throws when Cloudinary fails', async () => {
      jest
        .spyOn(cloudinary.api, 'delete_resources')
        .mockRejectedValue(new Error('down'));
      jest
        .spyOn(cloudinary.api, 'delete_resources_by_prefix')
        .mockRejectedValue(new Error('down'));

      await expect(
        service.deleteUserImages('user-1', ['a']),
      ).resolves.toBeUndefined();
    });
  });
});
