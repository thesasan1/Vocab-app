import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { CollectionsModule } from '../collections/collections.module';
import { LearningModule } from '../learning/learning.module';
import { VocabularyController } from './vocabulary.controller';
import { VocabularyService } from './vocabulary.service';

@Module({ imports: [LearningModule, NotificationsModule, BillingModule, CollectionsModule], controllers: [VocabularyController], providers: [VocabularyService], exports: [VocabularyService] })
export class VocabularyModule {}
