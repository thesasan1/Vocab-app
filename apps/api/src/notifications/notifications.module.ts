import { Module } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { LearningModule } from '../learning/learning.module';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PUSH_SENDER, WebPushSender } from './push';
import { PushController } from './push.controller';

@Module({
  imports: [LearningModule],
  controllers: [NotificationsController, PushController],
  providers: [
    NotificationsService,
    { provide: PUSH_SENDER, inject: [ENV], useFactory: (env: Env) => new WebPushSender(env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.VAPID_SUBJECT) },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
