import { DocumentReader } from '../documents/document-reader';
import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { CollectionsModule } from '../collections/collections.module';
import { JobsModule } from '../jobs/jobs.module';
import { VocabularyModule } from '../vocabulary/vocabulary.module';
import { CaptureController, InboxController } from './capture.controller';
import { CaptureService } from './capture.service';
import { InboxService } from './inbox.service';

@Module({ imports: [AiModule, JobsModule, VocabularyModule, CollectionsModule], controllers: [CaptureController, InboxController], providers: [CaptureService, InboxService, DocumentReader] })
export class CaptureModule {}
