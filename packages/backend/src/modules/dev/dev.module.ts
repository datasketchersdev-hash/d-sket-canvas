/**
 * DevModule (#1278)
 *
 * 운영 기본값에서는 비활성화된 내부 진단 엔드포인트:
 * - POST /internal/bug-capture — LLM regression 보고
 * - POST /internal/sentry-test/backend-5xx — Sentry rollout 검증
 */

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { BugCaptureController } from './bug-capture.controller';
import { BugCaptureService } from './bug-capture.service';
import { RegressionCorpus } from '../../entities/regression-corpus.entity';
import { SentryTestController } from './sentry-test.controller';
import {
  DEV_REGRESSION_CORPUS_REPOSITORY,
  TypeOrmDevRegressionCorpusRepository,
} from './repositories';

@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([RegressionCorpus])],
  controllers: [BugCaptureController, SentryTestController],
  providers: [
    BugCaptureService,
    { provide: DEV_REGRESSION_CORPUS_REPOSITORY, useClass: TypeOrmDevRegressionCorpusRepository },
  ],
  exports: [BugCaptureService],
})
export class DevModule {}
