import { buildDatabaseSslOptions } from './ssl.config';

describe('buildDatabaseSslOptions', () => {
  const neon = 'postgres://u:p@ep-x.us-east-2.aws.neon.tech/db';

  it('verifies certificates by default', () => {
    expect(buildDatabaseSslOptions({ DATABASE_URL: neon })).toEqual({
      rejectUnauthorized: true,
    });
  });

  it('loads a custom CA when DATABASE_CA is set', () => {
    const readFile = jest.fn().mockReturnValue('CA PEM');
    expect(
      buildDatabaseSslOptions(
        { DATABASE_URL: neon, DATABASE_CA: '/etc/ca.pem' },
        readFile,
      ),
    ).toEqual({ rejectUnauthorized: true, ca: 'CA PEM' });
    expect(readFile).toHaveBeenCalledWith('/etc/ca.pem');
  });

  it('allows disabling verification only for localhost with opt-in', () => {
    expect(
      buildDatabaseSslOptions({
        DATABASE_URL: 'postgres://u:p@localhost:5432/db',
        DATABASE_SSL_INSECURE: 'true',
      }),
    ).toEqual({ rejectUnauthorized: false });
  });

  it('refuses the insecure opt-in for remote databases', () => {
    expect(() =>
      buildDatabaseSslOptions({
        DATABASE_URL: neon,
        DATABASE_SSL_INSECURE: 'true',
      }),
    ).toThrow('only allowed for a localhost');
  });

  it('can disable TLS only for a localhost database', () => {
    expect(
      buildDatabaseSslOptions({
        DATABASE_URL: 'postgres://u:p@127.0.0.1:5432/db',
        DATABASE_SSL_DISABLED: 'true',
      }),
    ).toBe(false);
    expect(() =>
      buildDatabaseSslOptions({
        DATABASE_URL: neon,
        DATABASE_SSL_DISABLED: 'true',
      }),
    ).toThrow('localhost');
  });
});
