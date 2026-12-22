/** Everything the website reports. Anything else is rejected. */
export const WEB_EVENT_NAMES = [
  'page_view',
  'click',
  'contact_start',
  'contact_sent',
] as const;
export type WebEventName = (typeof WEB_EVENT_NAMES)[number];

export const METRICS_PERIODS = [7, 30, 90] as const;
export type MetricsPeriod = (typeof METRICS_PERIODS)[number];

/** Days are cut at midnight in Argentina, whatever the server timezone is. */
export const METRICS_TIME_ZONE = 'America/Argentina/Buenos_Aires';

export const ACCOUNTS_PAGE_SIZE = 25;

export const WEB_EVENT_RETENTION_MONTHS = 13;

const BOT_PATTERN =
  /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp|curl|wget|python|axios|node/i;

export function isBot(userAgent: string | undefined): boolean {
  return !userAgent || BOT_PATTERN.test(userAgent);
}

export type DeviceType = 'mobile' | 'desktop';

export function deviceFrom(userAgent: string): DeviceType {
  return /Mobi|Android|iPhone|iPad/i.test(userAgent) ? 'mobile' : 'desktop';
}
