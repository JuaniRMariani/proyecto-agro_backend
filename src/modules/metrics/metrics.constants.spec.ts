import { deviceFrom, isBot } from './metrics.constants';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

describe('web metrics user agents', () => {
  it('keeps people', () => {
    expect(isBot(IPHONE)).toBe(false);
    expect(isBot(MAC)).toBe(false);
  });

  it('drops crawlers, scripts and requests without a user agent', () => {
    expect(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true);
    expect(isBot('curl/8.7.1')).toBe(true);
    expect(isBot(undefined)).toBe(true);
  });

  it('tells phones from computers', () => {
    expect(deviceFrom(IPHONE)).toBe('mobile');
    expect(deviceFrom(MAC)).toBe('desktop');
  });
});
