import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { assistantMessageSchema, type AssistantMessageInput } from '@vocab/shared';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AssistantService } from './assistant.service';

/** The learning assistant (D-059). Changes it proposes run only through `actions/:id/confirm`. */
@ApiTags('assistant')
@ApiBearerAuth()
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  /** Ask something; the reply may carry results, links and proposed changes. One or two AI requests. */
  @Post('messages')
  @HttpCode(200)
  send(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(assistantMessageSchema)) body: AssistantMessageInput) {
    return this.assistant.send(u.userId, body);
  }

  @Get('conversations')
  conversations(@CurrentUser() u: AuthContext) {
    return this.assistant.conversations(u.userId);
  }

  @Get('conversations/:id')
  conversation(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.assistant.conversation(u.userId, id);
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.assistant.deleteConversation(u.userId, id);
  }

  @Post('actions/:id/confirm')
  @HttpCode(200)
  confirm(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.assistant.confirm(u.userId, id);
  }

  @Post('actions/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() u: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.assistant.cancel(u.userId, id);
  }
}
