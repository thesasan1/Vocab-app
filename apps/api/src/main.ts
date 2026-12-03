import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { AlertService } from './common/alerts';
import { JsonLogger } from './common/json-logger';
import { AI_PROVIDER, type AiProvider } from './ai/provider';
import { describeAi } from './ai/openai.provider';
import { loadDotEnv } from './config/dotenv';
import { loadEnv } from './config/env';

async function main(): Promise<void> {
  const fromFile = loadDotEnv();
  const env = loadEnv();
  const json = (env.LOG_FORMAT ?? (env.NODE_ENV === 'production' ? 'json' : 'pretty')) === 'json';
  const app = await NestFactory.create(AppModule, { bufferLogs: true, ...(json ? { logger: new JsonLogger() } : {}) });
  configureApp(app, env);
  const alerts = app.get(AlertService);
  process.on('unhandledRejection', (reason) => {
    Logger.error(`Unhandled rejection: ${reason instanceof Error ? reason.stack : String(reason)}`, 'Process');
    alerts.notify('unhandledRejection', `Unhandled promise rejection: ${reason instanceof Error ? reason.name + ': ' + reason.message.slice(0, 200) : 'unknown'}`);
  });
  if (fromFile) Logger.log('Loaded settings from .env', 'Bootstrap');
  Logger.log(describeAi(app.get<AiProvider>(AI_PROVIDER)), 'Bootstrap');
  await app.listen(env.PORT);
  Logger.log(`API listening on :${env.PORT}`, 'Bootstrap');
}

void main();
