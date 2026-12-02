import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { learningScopeSchema, type LearningScope } from '@vocab/shared';
import { z } from 'zod';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PracticeService } from './practice.service';
import { MODES, type Mode } from './quiz';

const modeSchema = z.enum(MODES as unknown as [Mode, ...Mode[]]);
/** Mode, size, and an optional scope (collections, categories, focus) the questions are drawn from. */
const quizQuery = learningScopeSchema.extend({ mode: modeSchema, count: z.coerce.number().int().min(1).max(20).default(10) });
const sentenceBody = z.object({ entryId: z.string().uuid(), sentence: z.string().trim().min(3).max(1000) }).strict();
const answerBody = z.object({ entryId: z.string().uuid(), mode: modeSchema, choice: z.string().min(1).max(2000) }).strict();

@ApiTags('practice')
@ApiBearerAuth()
@Controller('practice')
export class PracticeController {
  constructor(private readonly practice: PracticeService) {}

  @Get('modes')
  modes(@CurrentUser() u: AuthContext, @Query(new ZodValidationPipe(learningScopeSchema)) scope: LearningScope) {
    return this.practice.modes(u.userId, scope);
  }

  @Get('quiz')
  quiz(@CurrentUser() u: AuthContext, @Query(new ZodValidationPipe(quizQuery)) q: LearningScope & { mode: Mode; count: number }) {
    const { mode, count, ...scope } = q;
    return this.practice.quiz(u.userId, mode, count, scope);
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
