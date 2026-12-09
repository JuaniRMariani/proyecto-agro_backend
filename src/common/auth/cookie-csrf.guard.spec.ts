import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CookieCsrfGuard } from './cookie-csrf.guard';

function contextFor(
  method: string,
  headers: Record<string, string>,
  skip = false,
): { guard: CookieCsrfGuard; context: ExecutionContext } {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(skip),
  } as unknown as Reflector;
  const context = {
    getType: () => 'http',
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ method, headers }) }),
  } as unknown as ExecutionContext;
  return { guard: new CookieCsrfGuard(reflector), context };
}

describe('CookieCsrfGuard', () => {
  it('lets safe methods through', () => {
    const { guard, context } = contextFor('GET', { cookie: 'odc_at=x' });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('lets Bearer requests through without the header (mobile app)', () => {
    const { guard, context } = contextFor('POST', {
      authorization: 'Bearer fake-token',
      cookie: 'odc_at=x',
    });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('lets requests without session cookies through', () => {
    const { guard, context } = contextFor('POST', {});
    expect(guard.canActivate(context)).toBe(true);
  });

  it('rejects cookie-authenticated writes without X-Requested-With', () => {
    const { guard, context } = contextFor('POST', { cookie: 'odc_at=x' });
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    const refresh = contextFor('POST', { cookie: 'odc_rt=x' });
    expect(() => refresh.guard.canActivate(refresh.context)).toThrow(
      ForbiddenException,
    );
  });

  it('accepts cookie-authenticated writes with X-Requested-With', () => {
    const { guard, context } = contextFor('DELETE', {
      cookie: 'odc_at=x',
      'x-requested-with': 'XMLHttpRequest',
    });
    expect(guard.canActivate(context)).toBe(true);
  });

  it('skips public endpoints marked with @SkipCookieCsrf', () => {
    const { guard, context } = contextFor('POST', { cookie: 'odc_rt=x' }, true);
    expect(guard.canActivate(context)).toBe(true);
  });
});
