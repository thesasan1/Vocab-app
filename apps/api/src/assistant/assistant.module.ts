import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { CollectionsModule } from '../collections/collections.module';
import { PracticeModule } from '../practice/practice.module';
import { VocabularyModule } from '../vocabulary/vocabulary.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';

@Module({ imports: [AiModule, AnalyticsModule, CollectionsModule, PracticeModule, VocabularyModule], controllers: [AssistantController], providers: [AssistantService] })
export class AssistantModule {}
