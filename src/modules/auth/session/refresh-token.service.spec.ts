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
    ...partial,
  });
}

function setup(row: RefreshToken | null) {
  const manager = {
    findOne: jest.fn().mockResolvedValue(row),
    findOneBy: jest.fn().mockResolvedValue({
      id: 'user-1',
      email: 'a@b.c',
      role: 'producer',
      tokenVersion: 0,
    }),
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

  it('issues a sibling without revoking anything within the grace window', async () => {
    const row = makeRow({
      revokedAt: new Date(Date.now() - 5_000),
      replacedById: 'rt-2',
    });
    const { service, manager } = setup(row);
    const result = await service.rotate('fake-token');
    expect(result.kind).toBe('rotated');
    expect(manager.update).not.toHaveBeenCalled();
    expect(manager.insert).toHaveBeenCalledTimes(1);
    expect((manager.insert.mock.calls as unknown[][])[0][1]).toMatchObject({
      familyId: 'family-1',
    });
    expect(manager.save).not.toHaveBeenCalled();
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
});
