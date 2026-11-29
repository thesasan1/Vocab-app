import { Body, Controller, Delete, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { pushSubscriptionSchema, pushUnsubscribeSchema, type PushSubscriptionBody } from '@vocab/shared';
import type { Request } from 'express';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { NotificationsService } from './notifications.service';

@ApiTags('push')
@ApiBearerAuth()
@Controller('push')
export class PushController {
  constructor(private readonly notifications: NotificationsService) {}

  /** Whether push is configured, and the VAPID public key the browser subscribes with. */
  @Get('config')
  config() {
    return this.notifications.pushConfig();
  }

  @Post('subscriptions')
  @HttpCode(201)
  subscribe(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(pushSubscriptionSchema)) body: PushSubscriptionBody, @Req() req: Request) {
    return this.notifications.subscribe(u.userId, body, req.headers['user-agent']);
  }

  @Delete('subscriptions')
  @HttpCode(204)
  async unsubscribe(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(pushUnsubscribeSchema)) body: { endpoint: string }) {
    await this.notifications.unsubscribe(u.userId, body.endpoint);
  }

  /** Sends a test push to this user's devices. */
  @Post('test')
  @HttpCode(200)
  test(@CurrentUser() u: AuthContext) {
    return this.notifications.sendTestPush(u.userId);
  }
}
