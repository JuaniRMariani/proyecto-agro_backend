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
