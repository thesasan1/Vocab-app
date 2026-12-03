import { StorageModule } from './storage/storage.service';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule, type ThrottlerStorage } from '@nestjs/throttler';
import { THROTTLER_STORAGE, ThrottlerStorageModule } from './common/redis-throttler.storage';
import { AUTH_RATE_LIMITED } from './auth/auth.controller';
import { AuthModule } from './auth/auth.module';
import { ConfigModule, ENV } from './config/config.module';
import type { Env } from './config/env';
import { EmailModule } from './email/email.module';
import { HealthModule } from './health/health.module';
import { LearningModule } from './learning/learning.module';
import { AiModule } from './ai/ai.module';
import { BillingModule } from './billing/billing.module';
import { CaptureModule } from './capture/capture.module';
import { AssistantModule } from './assistant/assistant.module';
import { CollectionsModule } from './collections/collections.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { PracticeModule } from './practice/practice.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReviewsModule } from './reviews/reviews.module';
import { VocabularyModule } from './vocabulary/vocabulary.module';
import { PrismaModule } from './prisma/prisma.module';
import { AlertsModule } from './common/alerts';

@Module({
  imports: [
    ConfigModule,
    AlertsModule,
    PrismaModule,
    StorageModule,
    EmailModule,
    ThrottlerStorageModule,
    ThrottlerModule.forRootAsync({
      inject: [ENV, THROTTLER_STORAGE],
      // Shared Redis counters when REDIS_URL is set (D-036), otherwise per-instance memory.
      useFactory: (env: Env, storage: ThrottlerStorage | null) => ({
        ...(storage ? { storage } : {}),
        throttlers: [
          { name: 'default', ttl: 60_000, limit: env.RATE_LIMIT_PER_MINUTE },
          {
            name: 'auth',
            ttl: 60_000,
            limit: env.AUTH_RATE_LIMIT_PER_MINUTE,
            skipIf: (ctx) => !Reflect.getMetadata(AUTH_RATE_LIMITED, ctx.getHandler()),
          },
        ],
      }),
    }),
    HealthModule,
    AuthModule,
    LearningModule,
    VocabularyModule,
    ReviewsModule,
    AiModule,
    BillingModule,
    CollectionsModule,
    CaptureModule,
    AssistantModule,
    AnalyticsModule,
    PracticeModule,
    NotificationsModule,
  ],
  // Throttling runs before authentication so failed logins are counted.
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
