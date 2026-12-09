import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SYNC_MAX_ITEMS, SynchronizeDto } from './synchronize.dto';

async function errorsFor(payload: unknown): Promise<string[]> {
  const errors = await validate(plainToInstance(SynchronizeDto, payload));
  const flatten = (list: typeof errors): string[] =>
    list.flatMap((e) => [
      ...Object.values(e.constraints ?? {}),
      ...flatten(e.children ?? []),
    ]);
  return flatten(errors);
}

describe('SynchronizeDto limits', () => {
  it('accepts a regular payload', async () => {
    await expect(
      errorsFor({ cows: [{ tagNumber: '530' }], scores: [] }),
    ).resolves.toEqual([]);
  });

  it(`rejects more than ${SYNC_MAX_ITEMS} items per array`, async () => {
    const cows = Array.from({ length: SYNC_MAX_ITEMS + 1 }, (_, i) => ({
      tagNumber: String(i),
    }));
    const errors = await errorsFor({ cows });
    expect(errors.join()).toContain('No se pueden sincronizar más de 500');
  });

  it.each([
    ['cows', { tagNumber: 'x'.repeat(51) }],
    ['cows', { tagNumber: '1', breed: 'x'.repeat(101) }],
    ['cows', { tagNumber: '1', location: 'x'.repeat(201) }],
    ['scores', { cowTagNumber: '1', observation: 'x'.repeat(1001) }],
    ['scores', { cowTagNumber: '1', overrideReason: 'x'.repeat(301) }],
  ])('rejects oversized strings in %s', async (key, item) => {
    const errors = await errorsFor({ [key]: [item] });
    expect(errors.length).toBeGreaterThan(0);
  });
});

describe('SynchronizeDto imageUrl', () => {
  const previous = process.env.CLOUDINARY_CLOUD_NAME;
  beforeAll(() => {
    process.env.CLOUDINARY_CLOUD_NAME = 'fake-cloud';
  });
  afterAll(() => {
    process.env.CLOUDINARY_CLOUD_NAME = previous;
  });

  const score = (imageUrl: unknown) => ({
    scores: [{ cowTagNumber: '1', imageUrl }],
  });

  it('accepts null, blank and our own Cloudinary https URL', async () => {
    const own = 'https://res.cloudinary.com/fake-cloud/image/upload/v1/a.jpg';
    await expect(errorsFor(score(null))).resolves.toEqual([]);
    await expect(errorsFor(score(''))).resolves.toEqual([]);
    await expect(errorsFor(score(own))).resolves.toEqual([]);
  });

  it.each([
    'http://res.cloudinary.com/fake-cloud/image/upload/a.jpg',
    'https://res.cloudinary.com/other-cloud/image/upload/a.jpg',
    'https://evil.example.com/fake-cloud/a.jpg',
  ])('rejects %s', async (url) => {
    expect((await errorsFor(score(url))).length).toBeGreaterThan(0);
  });

  it('rejects out-of-range weights and epoch values', async () => {
    expect(
      (await errorsFor({ cows: [{ tagNumber: '1', weight: -1 }] })).length,
    ).toBeGreaterThan(0);
    expect(
      (await errorsFor({ cows: [{ tagNumber: '1', weight: 1e12 }] })).length,
    ).toBeGreaterThan(0);
    expect(
      (await errorsFor({ cows: [{ tagNumber: '1', updatedAt: 1e20 }] })).length,
    ).toBeGreaterThan(0);
  });
});
