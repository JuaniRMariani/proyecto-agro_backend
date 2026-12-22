import type { AccountRole } from '../user/account-role.enum';

export interface WebTotals {
  /** Distinct people per day, added up over the period. */
  visits: number;
  pageViews: number;
  clicks: number;
  registerVisits: number;
  contactStarted: number;
  contactSent: number;
}

export interface DailyMetrics {
  date: string;
  visits: number;
  pageViews: number;
  signups: number;
}

export interface RankedItem {
  key: string;
  count: number;
}

export interface AccountMetrics {
  total: number;
  new: number;
  previousNew: number;
  producers: number;
  veterinarians: number;
  professionals: number;
  withGoogle: number;
  activeLast7Days: number;
  cows: number;
  withCows: number;
  analyses: number;
  newAnalyses: number;
  previousNewAnalyses: number;
}

export interface MetricsSummary {
  days: number;
  generatedAt: string;
  accounts: AccountMetrics;
  web: { current: WebTotals; previous: WebTotals };
  daily: DailyMetrics[];
  pages: RankedItem[];
  sources: RankedItem[];
  clicks: RankedItem[];
  devices: RankedItem[];
}

export interface AccountRow {
  id: string;
  fullName: string;
  email: string;
  role: AccountRole;
  isAdmin: boolean;
  withGoogle: boolean;
  createdAt: Date;
  /** Last sign-in or session renewal still on record (up to 60 days). */
  lastSeenAt: Date | null;
  cows: number;
  analyses: number;
}

export interface AccountsPage {
  items: AccountRow[];
  total: number;
  page: number;
  pageSize: number;
}
