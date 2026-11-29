import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PracticeService } from './practice.service';
import { MODES, type Mode } from './quiz';

const modeSchema = z.enum(MODES as unknown as [Mode, ...Mode[]]);
const quizQuery = z.object({ mode: modeSchema, count: z.coerce.number().int().min(1).max(20).default(10) }).strict();
const sentenceBody = z.object({ entryId: z.string().uuid(), sentence: z.string().trim().min(3).max(1000) }).strict();
const answerBody = z.object({ entryId: z.string().uuid(), mode: modeSchema, choice: z.string().min(1).max(2000) }).strict();

@ApiTags('practice')
@ApiBearerAuth()
@Controller('practice')
export class PracticeController {
  constructor(private readonly practice: PracticeService) {}

  @Get('modes')
  modes(@CurrentUser() u: AuthContext) {
    return this.practice.modes(u.userId);
  }

  @Get('quiz')
  quiz(@CurrentUser() u: AuthContext, @Query(new ZodValidationPipe(quizQuery)) q: { mode: Mode; count: number }) {
    return this.practice.quiz(u.userId, q.mode, q.count);
  }

  @Post('sentence')
  @HttpCode(200)
  sentence(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(sentenceBody)) b: { entryId: string; sentence: string }) {
    return this.practice.sentence(u.userId, b.entryId, b.sentence);
  }

  @Post('answer')
  @HttpCode(200)
  answer(@CurrentUser() u: AuthContext, @Body(new ZodValidationPipe(answerBody)) b: { entryId: string; mode: Mode; choice: string }) {
    return this.practice.answer(u.userId, b.entryId, b.mode, b.choice);
  }
}
