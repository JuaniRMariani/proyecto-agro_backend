import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { createHmac } from 'crypto';
import { DataSource } from 'typeorm';
import type { AccountsQueryDto } from './dto/accounts-query.dto';
import type { TrackEventDto } from './dto/track-event.dto';
import {
  ACCOUNTS_PAGE_SIZE,
  deviceFrom,
  isBot,
  METRICS_TIME_ZONE,
  type MetricsPeriod,
  WEB_EVENT_RETENTION_MONTHS,
} from './metrics.constants';
import type {
  AccountMetrics,
  AccountRow,
  AccountsPage,
  DailyMetrics,
  MetricsSummary,
  RankedItem,
  WebTotals,
} from './metrics.types';
import { WebEvent } from './web-event.entity';

/** Start of the period: midnight in Argentina, `$1` days counting today. */
const PERIOD_START = `((date_trunc('day', now() AT TIME ZONE '${METRICS_TIME_ZONE}') - ($1::int - 1) * interval '1 day') AT TIME ZONE '${METRICS_TIME_ZONE}')`;
const PERIOD_LENGTH = `($1::int * interval '1 day')`;

/** `timestamp` columns hold the session's local time; this undoes it. */
const instant = (column: string) => `${column}::timestamptz`;
const day = (value: string) =>
  `(${value} AT TIME ZONE '${METRICS_TIME_ZONE}')::date`;

/** Same stretch of the previous period, so a half-finished today is fair. */
const inPrevious = (value: string) =>
  `${value} >= ${PERIOD_START} - ${PERIOD_LENGTH} AND ${value} < now() - ${PERIOD_LENGTH}`;

@Injectable()
export class MetricsService {
  private readonly logger = new Logger(MetricsService.name);
  private readonly visitorKey: string;

  constructor(
    private readonly dataSource: DataSource,
    configService: ConfigService,
  ) {
    this.visitorKey = `web-metrics:${configService.getOrThrow<string>('JWT_SECRET')}`;
  }

  async track(
    event: TrackEventDto,
    client: { ip: string | undefined; userAgent: string | undefined },
    now: Date = new Date(),
  ): Promise<void> {
    if (isBot(client.userAgent)) return;
    const userAgent = client.userAgent ?? '';
    await this.dataSource.manager.insert(WebEvent, {
      name: event.name,
      path: event.path,
      label: event.label ?? null,
      source: event.source ?? null,
      device: deviceFrom(userAgent),
      visitor: this.visitorId(client.ip ?? '', userAgent, now),
    });
  }

  async summary(days: MetricsPeriod): Promise<MetricsSummary> {
    const [current, previous, daily, pages, sources, clicks, devices] =
      await Promise.all([
        this.webTotals(days, `"createdAt" >= ${PERIOD_START}`),
        this.webTotals(days, inPrevious('"createdAt"')),
        this.daily(days),
        this.ranking(days, 'path', `name = 'page_view'`),
        this.ranking(days, 'source', `name = 'page_view'`),
        this.ranking(days, 'label', `name = 'click'`),
        this.ranking(days, 'device', `name = 'page_view'`),
      ]);
    return {
      days,
      generatedAt: new Date().toISOString(),
      accounts: await this.accounts(days),
      web: { current, previous },
      daily,
      pages,
      sources,
      clicks,
      devices,
    };
  }

  async listAccounts({
    page,
    search,
  }: AccountsQueryDto): Promise<AccountsPage> {
    // Escaped so that % and _ are searched literally.
    const pattern = `%${(search ?? '').trim().replace(/[\\%_]/g, '\\$&')}%`;
    const matches = `("fullName" ILIKE $1 OR email ILIKE $1)`;
    const [{ total }] = await this.dataSource.query<{ total: number }[]>(
      `SELECT count(*)::int AS "total" FROM "user" WHERE ${matches}`,
      [pattern],
    );
    const items = await this.dataSource.query<AccountRow[]>(
      `SELECT u.id, u."fullName", u.email, u.role, u."isAdmin",
              u."googleSub" IS NOT NULL AS "withGoogle",
              ${instant('u."createdAt"')} AS "createdAt",
              (SELECT max(t."createdAt") FROM "refresh_tokens" t
               WHERE t."userId" = u.id) AS "lastSeenAt",
              (SELECT count(*)::int FROM "cows" c
               WHERE c."userId" = u.id AND NOT c.deleted) AS "cows",
              (SELECT count(*)::int FROM "body_condition_scores" s
               JOIN "cows" c ON c.id = s."cowId"
               WHERE c."userId" = u.id AND NOT s.deleted) AS "analyses"
       FROM (
         SELECT * FROM "user" WHERE ${matches}
         ORDER BY "createdAt" DESC, id LIMIT $2 OFFSET $3
       ) u
       ORDER BY u."createdAt" DESC, u.id`,
      [pattern, ACCOUNTS_PAGE_SIZE, (page - 1) * ACCOUNTS_PAGE_SIZE],
    );
    return { items, total, page, pageSize: ACCOUNTS_PAGE_SIZE };
  }

  @Cron(CronExpression.EVERY_DAY_AT_4AM, { name: 'web-events-cleanup' })
  async cleanup(): Promise<void> {
    try {
      await this.dataSource.query(
        `DELETE FROM "web_events" WHERE "createdAt" < now() - $1::int * interval '1 month'`,
        [WEB_EVENT_RETENTION_MONTHS],
      );
    } catch (error) {
      this.logger.error(
        'Web events cleanup failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private visitorId(ip: string, userAgent: string, now: Date): string {
    const date = now.toLocaleDateString('en-CA', {
      timeZone: METRICS_TIME_ZONE,
    });
    return createHmac('sha256', this.visitorKey)
      .update(`${date}|${ip}|${userAgent}`)
      .digest('hex')
      .slice(0, 32);
  }

  private async webTotals(days: number, range: string): Promise<WebTotals> {
    const [row] = await this.dataSource.query<WebTotals[]>(
      `SELECT
         count(DISTINCT visitor) FILTER (WHERE name = 'page_view')::int AS "visits",
         count(*) FILTER (WHERE name = 'page_view')::int AS "pageViews",
         count(*) FILTER (WHERE name = 'click')::int AS "clicks",
         count(DISTINCT visitor) FILTER (WHERE name = 'page_view' AND path = '/register')::int AS "registerVisits",
         count(DISTINCT visitor) FILTER (WHERE name = 'contact_start')::int AS "contactStarted",
         count(*) FILTER (WHERE name = 'contact_sent')::int AS "contactSent"
       FROM "web_events" WHERE ${range}`,
      [days],
    );
    return row;
  }

  private daily(days: number): Promise<DailyMetrics[]> {
    const start = day(PERIOD_START);
    return this.dataSource.query<DailyMetrics[]>(
      `WITH visits AS (
         SELECT ${day('"createdAt"')} AS date,
                count(DISTINCT visitor)::int AS visits,
                count(*)::int AS page_views
         FROM "web_events"
         WHERE name = 'page_view' AND "createdAt" >= ${PERIOD_START}
         GROUP BY 1
       ), signups AS (
         SELECT ${day(instant('"createdAt"'))} AS date, count(*)::int AS signups
         FROM "user"
         WHERE ${instant('"createdAt"')} >= ${PERIOD_START}
         GROUP BY 1
       )
       SELECT to_char(${start} + n, 'YYYY-MM-DD') AS "date",
              coalesce(visits.visits, 0) AS "visits",
              coalesce(visits.page_views, 0) AS "pageViews",
              coalesce(signups.signups, 0) AS "signups"
       FROM generate_series(0, $1::int - 1) AS n
       LEFT JOIN visits ON visits.date = ${start} + n
       LEFT JOIN signups ON signups.date = ${start} + n
       ORDER BY n`,
      [days],
    );
  }

  private ranking(
    days: number,
    column: 'path' | 'source' | 'label' | 'device',
    filter: string,
  ): Promise<RankedItem[]> {
    return this.dataSource.query<RankedItem[]>(
      `SELECT "${column}" AS "key", count(*)::int AS "count"
       FROM "web_events"
       WHERE ${filter} AND "${column}" IS NOT NULL AND "createdAt" >= ${PERIOD_START}
       GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`,
      [days],
    );
  }

  private async accounts(days: number): Promise<AccountMetrics> {
    const userCreated = instant('"createdAt"');
    const [row] = await this.dataSource.query<AccountMetrics[]>(
      `SELECT u.*, c.*, s.*,
         (SELECT count(DISTINCT "userId")::int FROM "refresh_tokens"
          WHERE "createdAt" >= now() - interval '7 days') AS "activeLast7Days"
       FROM (
         SELECT count(*)::int AS "total",
           count(*) FILTER (WHERE ${userCreated} >= ${PERIOD_START})::int AS "new",
           count(*) FILTER (WHERE ${inPrevious(userCreated)})::int AS "previousNew",
           count(*) FILTER (WHERE role = 'producer')::int AS "producers",
           count(*) FILTER (WHERE role = 'veterinarian')::int AS "veterinarians",
           count(*) FILTER (WHERE role = 'professional')::int AS "professionals",
           count(*) FILTER (WHERE "googleSub" IS NOT NULL)::int AS "withGoogle"
         FROM "user"
       ) u
       CROSS JOIN (
         SELECT count(*)::int AS "cows",
                count(DISTINCT "userId")::int AS "withCows"
         FROM "cows" WHERE NOT deleted
       ) c
       CROSS JOIN (
         SELECT count(*)::int AS "analyses",
           count(*) FILTER (WHERE ${userCreated} >= ${PERIOD_START})::int AS "newAnalyses",
           count(*) FILTER (WHERE ${inPrevious(userCreated)})::int AS "previousNewAnalyses"
         FROM "body_condition_scores" WHERE NOT deleted
       ) s`,
      [days],
    );
    return row;
  }
}
