// Must be the first import of main.ts so Sentry can instrument the app.
import 'dotenv/config';
import * as Sentry from '@sentry/nestjs';
import { buildSentryOptions } from './common/observability/sentry.config';

const options = buildSentryOptions(process.env);
if (options) {
  Sentry.init(options);
}
