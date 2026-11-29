import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { changePasswordSchema, deleteAccountSchema, updateProfileSchema, updateSettingsSchema, type UpdateSettingsInput } from '@vocab/shared';
import type { Response } from 'express';
import { REFRESH_COOKIE } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UsersService } from './users.service';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  me(@CurrentUser() u: AuthContext) {
    return this.users.me(u.userId);
  }

  @Patch()
  update(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(updateProfileSchema)) body: { name?: string | null }) {
    return this.users.updateProfile(u.userId, body);
  }

  @Get('settings')
  settings(@CurrentUser() u: AuthContext) {
    return this.users.settings(u.userId);
  }

  @Patch('settings')
  updateSettings(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(updateSettingsSchema)) body: UpdateSettingsInput) {
    return this.users.updateSettings(u.userId, body);
  }

  @Get('sessions')
  sessions(@CurrentUser() u: AuthContext) {
    return this.users.sessions(u.userId, u.sessionId);
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  async revokeSession(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.users.revokeSession(u.userId, id);
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(changePasswordSchema)) body: { currentPassword: string; newPassword: string }) {
    await this.auth.changePassword(u.userId, u.sessionId, body.currentPassword, body.newPassword);
  }

  /** Permanent. Requires the password and the literal confirmation "DELETE". */
  @Delete()
  @HttpCode(204)
  async deleteAccount(
    @CurrentUser() u: AuthContext,
    @Body(new ZodValidationPipe(deleteAccountSchema)) body: { password: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.deleteAccount(u.userId, body.password);
    res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
  }
}
