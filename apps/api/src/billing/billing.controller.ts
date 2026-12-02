import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PLAN_LIMITS, PRO_PRICES, TRIAL_DAYS, isRegion, regionForCountry } from '@vocab/shared';
import type { Request } from 'express';
import { CurrentUser, Public, type AuthContext } from '../auth/decorators';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { BillingService } from './billing.service';
import { countryFor } from './geo';

@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Plans and prices for the visitor's region (by IP), or the region they picked. */
  @Public()
  @Get('plans')
  plans(@Req() req: Request, @Query('region') picked?: string) {
    const country = countryFor(req, this.env.GEO_COUNTRY_HEADER);
    const detected = regionForCountry(country);
    const region = isRegion(picked) ? picked : detected;
    return { region, detectedRegion: detected, trialDays: TRIAL_DAYS, limits: PLAN_LIMITS, pro: PRO_PRICES[region], checkoutAvailable: false };
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentUser() u: AuthContext) {
    return this.billing.state(u.userId);
  }
}
