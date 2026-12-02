import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { DisabledAiProvider, MockAiProvider } from './mock.provider';
import { OpenAiProvider, openRouterProvider } from './openai.provider';
import { AI_PROVIDER, type AiProvider } from './provider';

@Module({
  imports: [BillingModule],
  controllers: [AiController],
  providers: [
    AiService,
    {
      provide: AI_PROVIDER,
      inject: [ENV],
      useFactory: (env: Env): AiProvider => {
        if (env.AI_PROVIDER === 'openai' && env.OPENAI_API_KEY) return new OpenAiProvider(env.OPENAI_API_KEY, env.AI_MODEL, env.AI_BASE_URL);
        if (env.AI_PROVIDER === 'openrouter' && env.OPENROUTER_API_KEY) return openRouterProvider(env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL, env.WEB_ORIGIN);
        return env.AI_PROVIDER === 'none' ? new DisabledAiProvider() : new MockAiProvider();
      },
    },
  ],
  exports: [AiService],
})
export class AiModule {}
