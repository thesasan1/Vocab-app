import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AlertService } from './common/alerts';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { requestContextMiddleware } from './common/request-context';
import type { Env } from './config/env';

/** Shared app configuration for main.ts and integration tests. */
export function configureApp(app: INestApplication, env: Pick<Env, 'WEB_ORIGIN' | 'NODE_ENV'> & Partial<Pick<Env, 'TRUST_PROXY_HOPS'>>): void {
  // Client IPs (rate limiting, session metadata) come from X-Forwarded-For only through trusted proxies.
  if (env.TRUST_PROXY_HOPS) (app as INestApplication & { set(k: string, v: unknown): void }).set('trust proxy', env.TRUST_PROXY_HOPS);
  app.use(requestContextMiddleware(env.NODE_ENV !== 'test'));
  app.use(helmet());
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true });
  app.setGlobalPrefix('api/v1', { exclude: ['health/live', 'health/ready'] });
  // Alerts are optional here so slim test apps (without AlertsModule) still boot.
  let alerts: AlertService | undefined;
  try {
    alerts = app.get(AlertService, { strict: false });
  } catch {
    alerts = undefined;
  }
  app.useGlobalFilters(new AllExceptionsFilter(alerts));
  app.enableShutdownHooks();
  if (env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder().setTitle('Vocab API').setVersion('0.1.0').addBearerAuth().build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));
  }
}
