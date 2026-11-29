import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { aiGenerateRequestSchema, type AiGenerateRequest } from '@vocab/shared';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AiService } from './ai.service';

@ApiTags('ai')
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  /** Which provider is active, so the UI can label mock output. */
  @Get('status')
  status() {
    return this.ai.status();
  }

  /** Suggests values for an entry's fields. A preview only: nothing is saved. */
  @Post('suggest-entry')
  @HttpCode(200)
  suggest(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(aiGenerateRequestSchema)) body: AiGenerateRequest) {
    return this.ai.suggestEntry(u.userId, body);
  }
}
