import type { DataSource } from 'typeorm';
import { REFRESH_REUSE_GRACE_MS } from '../auth.constants';
import { RefreshToken } from './refresh-token.entity';
import { RefreshTokenService } from './refresh-token.service';

function makeRow(partial: Partial<RefreshToken> = {}): RefreshToken {
  return Object.assign(new RefreshToken(), {
    id: 'rt-1',
    userId: 'user-1',
    familyId: 'family-1',
    tokenHash: 'h',
    tokenVersion: 0,
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    replacedById: null,
    graceUsedAt: null,
    client: 'web',
    ...partial,
  });
}

function setup(
  row: RefreshToken | null,
  options: { successor?: RefreshToken | null; familyRevoked?: boolean } = {},
) {
  const user = {
    id: 'user-1',
    email: 'a@b.c',
    role: 'producer',
    tokenVersion: 0,
  };
  const manager = {
    findOne: jest.fn().mockResolvedValue(row),
    findOneBy: jest.fn((entity: unknown) =>
      Promise.resolve(
        entity === RefreshToken
          ? options.successor === undefined
            ? makeRow({ id: 'rt-2' })
            : options.successor
          : user,
      ),
    ),
    existsBy: jest.fn().mockResolvedValue(options.familyRevoked ?? false),
    insert: jest.fn().mockResolvedValue(undefined),
    update: jest.fn().mockResolvedValue(undefined),
    save: jest.fn().mockResolvedValue(undefined),
  };
  const dataSource = {
    manager,
    transaction: jest.fn((work: (m: typeof manager) => unknown) =>
      work(manager),
    ),
  } as unknown as DataSource;
  return { service: new RefreshTokenService(dataSource), manager };
}

function spent(partial: Partial<RefreshToken> = {}): RefreshToken {
  return makeRow({
    revokedAt: new Date(Date.now() - 5_000),
    replacedById: 'rt-2',
    ...partial,
  });
}

describe('RefreshTokenService.rotate', () => {
  it('rotates a live token and revokes the presented one', async () => {
    const row = makeRow();
    const { service, manager } = setup(row);
    const result = await service.rotate('fake-token');
    expect(result.kind).toBe('rotated');
    expect(row.revokedAt).toBeInstanceOf(Date);
    expect(row.replacedById).not.toBeNull();
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('issues a sibling without revoking anything within the grace window (two tabs)', async () => {
    const row = spent();
    const { service, manager } = setup(row);
    const result = await service.rotate('fake-token');
    expect(result.kind).toBe('rotated');
    expect(manager.update).not.toHaveBeenCalled();
    expect(manager.insert).toHaveBeenCalledTimes(1);
    expect((manager.insert.mock.calls as unknown[][])[0][1]).toMatchObject({
      familyId: 'family-1',
    });
    expect(row.graceUsedAt).toBeInstanceOf(Date);
    expect(row.replacedById).toBe('rt-2');
  });

  it('allows the grace only once: the second replay revokes the family', async () => {
    const row = spent({ graceUsedAt: new Date() });
    const { service, manager } = setup(row);
    await expect(service.rotate('fake-token')).resolves.toEqual({
      kind: 'invalid',
    });
    expect(manager.update).toHaveBeenCalledTimes(1);
    expect(manager.insert).not.toHaveBeenCalled();
  });

  it('gives no grace after logout or family revocation', async () => {
    const { service, manager } = setup(spent(), { familyRevoked: true });
    await expect(service.rotate('fake-token')).resolves.toEqual({
      kind: 'invalid',
    });
    expect(manager.insert).not.toHaveBeenCalled();
  });

  it('gives no grace when the direct successor is gone, revoked or expired', async () => {
    for (const successor of [
      null,
      makeRow({ id: 'rt-2', revokedAt: new Date() }),
      makeRow({ id: 'rt-2', expiresAt: new Date(Date.now() - 1) }),
    ]) {
      const { service, manager } = setup(spent(), { successor });
      await expect(service.rotate('fake-token')).resolves.toEqual({
        kind: 'invalid',
      });
      expect(manager.insert).not.toHaveBeenCalled();
    }
  });

  it('revokes the whole family when reuse happens after the grace window', async () => {
    const row = makeRow({
      revokedAt: new Date(Date.now() - REFRESH_REUSE_GRACE_MS - 1_000),
      replacedById: 'rt-2',
    });
    const { service, manager } = setup(row);
    await expect(service.rotate('fake-token')).resolves.toEqual({
      kind: 'invalid',
    });
    expect(manager.update).toHaveBeenCalledTimes(1);
    expect(manager.insert).not.toHaveBeenCalled();
  });

  it('never gives a grace window to tokens revoked by logout', async () => {
    const row = makeRow({ revokedAt: new Date(), replacedById: null });
    const { service, manager } = setup(row);
    await expect(service.rotate('fake-token')).resolves.toEqual({
      kind: 'invalid',
    });
    expect(manager.update).toHaveBeenCalledTimes(1);
  });

  it('rejects unknown tokens', async () => {
    const { service } = setup(null);
    await expect(service.rotate('fake-token')).resolves.toEqual({
      kind: 'invalid',
    });
  });

  it('keeps the family client and its 60-day TTL when rotating an android token', async () => {
    const row = makeRow({ client: 'android' });
    const { service, manager } = setup(row);
    const before = Date.now();
    const result = await service.rotate('fake-token', 'android');
    expect(result.kind).toBe('rotated');
    const inserted = (manager.insert.mock.calls as unknown[][])[0][1] as {
      client: string;
      expiresAt: Date;
    };
    expect(inserted.client).toBe('android');
    const days = (inserted.expiresAt.getTime() - before) / 86_400_000;
    expect(days).toBeGreaterThan(59.9);
    expect(days).toBeLessThan(60.1);
  });

  it('refuses a token presented in the other client mode', async () => {
    const { service } = setup(makeRow({ client: 'web' }));
    await expect(service.rotate('fake-token', 'android')).resolves.toEqual({
      kind: 'invalid',
    });
    const mobile = setup(makeRow({ client: 'android' }));
    await expect(mobile.service.rotate('fake-token')).resolves.toEqual({
      kind: 'invalid',
    });
  });
});
