import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { UsersController } from '../users/users.controller';
import { UsersService } from '../users/users.service';
import { AccessTokenService } from './access-token.service';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';

@Module({
  controllers: [AuthController, UsersController],
  providers: [AuthService, PasswordService, AccessTokenService, UsersService, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [AuthService, AccessTokenService],
})
export class AuthModule {}
