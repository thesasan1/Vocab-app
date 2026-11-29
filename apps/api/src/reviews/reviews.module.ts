import { Module } from '@nestjs/common';
import { LearningModule } from '../learning/learning.module';
import { VocabularyModule } from '../vocabulary/vocabulary.module';
import { ArchiveController, ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';

@Module({ imports: [LearningModule, VocabularyModule], controllers: [ReviewsController, ArchiveController], providers: [ReviewsService] })
export class ReviewsModule {}
