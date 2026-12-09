import {
  buildCorsOptions,
  isSwaggerEnabled,
  parseCorsOrigins,
} from './security.config';

type OriginFn = (
  origin: string | undefined,
  cb: (err: Error | null, allow?: boolean) => void,
) => void;

function evaluate(origins: string[], origin: string | undefined): boolean {
  const options = buildCorsOptions(origins);
  let result: boolean | undefined;
  (options.origin as OriginFn)(origin, (_err, allow) => {
    result = allow;
  });
  return result === true;
}

describe('security config', () => {
  it('parses a comma separated allowlist and trims trailing slashes', () => {
    expect(
      parseCorsOrigins(' https://a.example.com/ ,https://b.example.com,, '),
    ).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('defaults to localhost:3000 when CORS_ORIGINS is empty', () => {
    expect(parseCorsOrigins(undefined)).toEqual(['http://localhost:3000']);
    expect(parseCorsOrigins('  ')).toEqual(['http://localhost:3000']);
  });

  it('allows listed origins and requests without Origin', () => {
    const origins = ['https://app.example.com'];
    expect(evaluate(origins, 'https://app.example.com')).toBe(true);
    expect(evaluate(origins, undefined)).toBe(true);
  });

  it('rejects origins outside the allowlist', () => {
    expect(evaluate(['https://app.example.com'], 'https://evil.com')).toBe(
      false,
    );
  });

  it('mounts Swagger outside production or when explicitly enabled', () => {
    expect(isSwaggerEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(isSwaggerEnabled({})).toBe(true);
    expect(isSwaggerEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(
      isSwaggerEnabled({ NODE_ENV: 'production', SWAGGER_ENABLED: 'true' }),
    ).toBe(true);
  });
});
