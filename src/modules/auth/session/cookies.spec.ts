import { readCookie } from './cookies';

describe('readCookie', () => {
  it('reads a named cookie among several', () => {
    expect(readCookie('a=1; odc_at=abc.def; b=2', 'odc_at')).toBe('abc.def');
  });

  it('returns null when absent, empty header or malformed encoding', () => {
    expect(readCookie(undefined, 'odc_at')).toBeNull();
    expect(readCookie('a=1', 'odc_at')).toBeNull();
    expect(readCookie('odc_at=%E0%A4%A', 'odc_at')).toBeNull();
  });

  it('does not match on a name suffix', () => {
    expect(readCookie('x_odc_at=evil', 'odc_at')).toBeNull();
  });
});
