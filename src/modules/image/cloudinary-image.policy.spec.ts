import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { CloudinaryImagePolicy } from './cloudinary-image.policy';

describe('CloudinaryImagePolicy', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const otherId = '22222222-2222-4222-8222-222222222222';
  const publicId = `users/${userId}/analysis/analysis_abc-123`;
  const url = `https://res.cloudinary.com/test-cloud/image/upload/v1730000000/${publicId}.jpg`;
  const policy = new CloudinaryImagePolicy({
    get: () => 'test-cloud',
  } as unknown as ConfigService);

  it('accepts references inside the user folder of our cloud', () => {
    expect(() =>
      policy.assertOwned(userId, { imageUrl: url, imagePublicId: publicId }),
    ).not.toThrow();
    expect(() =>
      policy.assertOwned(userId, { imageUrl: null, imagePublicId: null }),
    ).not.toThrow();
  });

  it.each([
    ['another user folder', { imagePublicId: `users/${otherId}/analysis/x` }],
    ['legacy shared folder', { imagePublicId: 'analysis/analysis_abc' }],
    [
      'path traversal',
      { imagePublicId: `users/${userId}/analysis/../../${otherId}/x` },
    ],
    ['another cloud', { imageUrl: url.replace('test-cloud', 'evil-cloud') }],
    [
      'another host',
      { imageUrl: url.replace('res.cloudinary.com', 'evil.com') },
    ],
    ['plain http', { imageUrl: url.replace('https:', 'http:') }],
    ['not a url', { imageUrl: 'nope' }],
    [
      'url and public id mismatch',
      {
        imageUrl: url,
        imagePublicId: `users/${userId}/analysis/analysis_other`,
      },
    ],
  ])('rejects %s', (_label, ref) => {
    expect(() => policy.assertOwned(userId, ref)).toThrow(BadRequestException);
  });
});
