import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser, type AuthContext } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AnalyticsService } from './analytics.service';

const activityQuery = z.object({ days: z.coerce.number().int().min(7).max(90).default(30) }).strict();

@ApiTags('analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('summary')
  summary(@CurrentUser() u: AuthContext) {
    return this.analytics.summary(u.userId);
  }

  @Get('activity')
  activity(@CurrentUser() u: AuthContext, @Query(new ZodValidationPipe(activityQuery)) q: { days: number }) {
    return this.analytics.activity(u.userId, q.days);
  }
}
