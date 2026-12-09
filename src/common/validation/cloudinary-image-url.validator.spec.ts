import { isOwnCloudinaryImageUrl } from './cloudinary-image-url.validator';

const CLOUD = 'fake-cloud';
const valid = `https://res.cloudinary.com/${CLOUD}/image/upload/v1/users/u/analysis/a.jpg`;

describe('isOwnCloudinaryImageUrl', () => {
  it('accepts https URLs of our cloud', () => {
    expect(isOwnCloudinaryImageUrl(valid, CLOUD)).toBe(true);
  });

  it.each([
    ['other cloud', valid.replace(CLOUD, 'other')],
    ['http', valid.replace('https', 'http')],
    ['other host', valid.replace('res.cloudinary.com', 'evil.example.com')],
    [
      'lookalike host',
      valid.replace('res.cloudinary.com', 'res.cloudinary.com.evil.io'),
    ],
    ['userinfo', `https://res.cloudinary.com@evil.io/${CLOUD}/a.jpg`],
    ['explicit port', valid.replace('.com/', '.com:8443/')],
    ['not a url', 'javascript:alert(1)'],
    ['empty', ''],
  ])('rejects %s', (_label, url) => {
    expect(isOwnCloudinaryImageUrl(url, CLOUD)).toBe(false);
  });

  it('fails closed when the cloud name is not configured', () => {
    expect(isOwnCloudinaryImageUrl(valid, '')).toBe(false);
  });
});
