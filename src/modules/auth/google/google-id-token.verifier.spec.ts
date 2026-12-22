import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import { GoogleIdTokenVerifier } from './google-id-token.verifier';

function verifierWith(clientIds: string | undefined): GoogleIdTokenVerifier {
  const config = {
    get: jest.fn().mockReturnValue(clientIds),
  } as unknown as ConfigService;
  return new GoogleIdTokenVerifier(config);
}

function mockPayload(payload: Partial<TokenPayload> | Error) {
  const spy = jest.spyOn(OAuth2Client.prototype, 'verifyIdToken');
  if (payload instanceof Error) return spy.mockRejectedValue(payload as never);
  return spy.mockResolvedValue({
    getPayload: () => payload as TokenPayload,
  } as never);
}

describe('GoogleIdTokenVerifier', () => {
  afterEach(() => jest.restoreAllMocks());

  it('answers 503 when no client id is configured', async () => {
    await expect(verifierWith(undefined).verify('t')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('checks the token against every configured client id', async () => {
    const spy = mockPayload({
      sub: '123',
      email: ' User@Gmail.com ',
      email_verified: true,
      name: ' Juan Pérez ',
    });

    await expect(verifierWith('web-id, other-id').verify('t')).resolves.toEqual(
      { sub: '123', email: 'user@gmail.com', fullName: 'Juan Pérez' },
    );
    expect(spy.mock.calls[0][0]).toEqual({
      idToken: 't',
      audience: ['web-id', 'other-id'],
    });
  });

  it('falls back to the email name when Google sends no name', async () => {
    mockPayload({ sub: '1', email: 'campo@gmail.com', email_verified: true });

    await expect(verifierWith('web-id').verify('t')).resolves.toEqual(
      expect.objectContaining({ fullName: 'campo' }),
    );
  });

  it('rejects tokens Google does not accept', async () => {
    mockPayload(new Error('Wrong recipient'));

    await expect(verifierWith('web-id').verify('t')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects accounts without a verified email', async () => {
    mockPayload({ sub: '1', email: 'x@example.com', email_verified: false });

    await expect(verifierWith('web-id').verify('t')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
