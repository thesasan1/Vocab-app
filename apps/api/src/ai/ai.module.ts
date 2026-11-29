import { Module } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { DisabledAiProvider, MockAiProvider } from './mock.provider';
import { OpenAiProvider } from './openai.provider';
import { AI_PROVIDER, type AiProvider } from './provider';

@Module({
  controllers: [AiController],
  providers: [
    AiService,
    {
      provide: AI_PROVIDER,
      inject: [ENV],
      useFactory: (env: Env): AiProvider =>
        env.AI_PROVIDER === 'openai' && env.OPENAI_API_KEY ? new OpenAiProvider(env.OPENAI_API_KEY, env.AI_MODEL, env.AI_BASE_URL) : env.AI_PROVIDER === 'none' ? new DisabledAiProvider() : new MockAiProvider(),
    },
  ],
  exports: [AiService],
})
export class AiModule {}
