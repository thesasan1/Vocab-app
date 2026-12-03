import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { BillingModule } from '../billing/billing.module';
import { CollectionsModule } from '../collections/collections.module';
import { LearningModule } from '../learning/learning.module';
import { DuplicatesService } from './duplicates.service';
import { VocabularyController } from './vocabulary.controller';
import { VocabularyService } from './vocabulary.service';

@Module({ imports: [AiModule, LearningModule, NotificationsModule, BillingModule, CollectionsModule], controllers: [VocabularyController], providers: [VocabularyService, DuplicatesService], exports: [VocabularyService, DuplicatesService] })
export class VocabularyModule {}
