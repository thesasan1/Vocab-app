import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/http-exception.filter';
import type { Env } from './config/env';

/** Shared app configuration for main.ts and integration tests. */
export function configureApp(app: INestApplication, env: Pick<Env, 'WEB_ORIGIN' | 'NODE_ENV'>): void {
  app.use(helmet());
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true });
  app.setGlobalPrefix('api/v1', { exclude: ['health/live', 'health/ready'] });
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
  if (env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder().setTitle('Vocab API').setVersion('0.1.0').addBearerAuth().build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));
  }
}
