import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() u: AuthContext) {
    return this.notifications.list(u.userId);
  }

  @Get('unread-count')
  unread(@CurrentUser() u: AuthContext) {
    return this.notifications.unreadCount(u.userId);
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@CurrentUser() u: AuthContext) {
    await this.notifications.markAllRead(u.userId);
  }

  @Post(':id/read')
  @HttpCode(204)
  async read(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.notifications.markRead(u.userId, id);
  }

  @Post(':id/dismiss')
  @HttpCode(204)
  async dismiss(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.notifications.dismiss(u.userId, id);
  }
}
