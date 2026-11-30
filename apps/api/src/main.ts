import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { JsonLogger } from './common/json-logger';
import { loadEnv } from './config/env';

async function main(): Promise<void> {
  const env = loadEnv();
  const json = (env.LOG_FORMAT ?? (env.NODE_ENV === 'production' ? 'json' : 'pretty')) === 'json';
  const app = await NestFactory.create(AppModule, { bufferLogs: true, ...(json ? { logger: new JsonLogger() } : {}) });
  configureApp(app, env);
  await app.listen(env.PORT);
  Logger.log(`API listening on :${env.PORT}`, 'Bootstrap');
}

void main();
