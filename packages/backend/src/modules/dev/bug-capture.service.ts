/**
 * BugCaptureService (#1278)
 *
 * Fan-out:
 * 1. regression_corpus DB 적재
 * 2. GitLab API 자동 이슈 생성 (GITLAB_TOKEN 있을 때)
 * 3. Telegram 알림 (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID 있을 때)
 */

import { Injectable, Logger, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RegressionCorpus, UserLabel } from '../../entities/regression-corpus.entity';
import { BugCaptureDto } from './bug-capture.dto';
import {
  DEV_REGRESSION_CORPUS_REPOSITORY,
  IDevRegressionCorpusRepository,
} from './repositories';

interface BugCaptureResult {
  id: string;
  gitlabIssueUrl: string | null;
  telegramSent: boolean;
}

@Injectable()
export class BugCaptureService {
  private readonly logger = new Logger(BugCaptureService.name);
  private readonly gitlabToken: string | undefined;
  private readonly gitlabProjectId: string;
  private readonly telegramBotToken: string | undefined;
  private readonly telegramChatId: string | undefined;

  constructor(
    @Inject(DEV_REGRESSION_CORPUS_REPOSITORY)
    private readonly repo: IDevRegressionCorpusRepository,
    private readonly configService: ConfigService,
  ) {
    this.gitlabToken = this.configService.get<string>('GITLAB_TOKEN');
    this.gitlabProjectId = this.configService.get<string>(
      'GITLAB_PROJECT_ID',
      'd-sket/core/d-sket-canvas',
    );
    this.telegramBotToken = this.configService.get<string>('TELEGRAM_BOT_TOKEN');
    this.telegramChatId = this.configService.get<string>('TELEGRAM_CHAT_ID');
  }

  async capture(dto: BugCaptureDto): Promise<BugCaptureResult> {
    // 1. DB 적재
    const gitSha = await this.getGitSha();
    const saved = await this.repo.create({
      fixtureId: dto.fixtureId ?? null,
      transcript: dto.transcript ?? null,
      generatedGraphIR: dto.result ?? null,
      userLabel: (dto.label ?? 'awkward') as UserLabel,
      reason: dto.reason ?? null,
      gitSha,
      source: 'dev-drawer',
      prompt: dto.prompt ?? null,
      mode: dto.mode ?? null,
    });
    this.logger.log(`[bug-capture] Saved regression corpus: ${saved.id} label=${dto.label}`);

    // 2. GitLab 이슈 (비동기, 실패해도 무시)
    let gitlabIssueUrl: string | null = null;
    if (this.gitlabToken && dto.label !== 'good') {
      gitlabIssueUrl = await this.createGitlabIssue(dto, saved.id).catch(err => {
        this.logger.warn(`[bug-capture] GitLab issue creation failed: ${err.message}`);
        return null;
      });
    }

    // 3. Telegram 알림 (비동기, 실패해도 무시)
    let telegramSent = false;
    if (this.telegramBotToken && this.telegramChatId && dto.label !== 'good') {
      telegramSent = await this.sendTelegramNotification(dto, saved.id).catch(() => false);
    }

    return { id: saved.id, gitlabIssueUrl, telegramSent };
  }

  private async getGitSha(): Promise<string | null> {
    try {
      const { execSync } = await import('child_process');
      return execSync('git rev-parse --short HEAD', { encoding: 'utf-8' }).trim();
    } catch {
      return null;
    }
  }

  private async createGitlabIssue(dto: BugCaptureDto, corpusId: string): Promise<string | null> {
    const labels = ['auto-reported', 'llm-regression'];
    if (dto.fixtureId) labels.push(`repro:fixture-${dto.fixtureId}`);

    const title = `[auto] LLM regression: ${dto.label}${dto.fixtureId ? ` (fixture: ${dto.fixtureId})` : ''}`;
    const body = [
      `## Auto-reported LLM Regression`,
      '',
      `**Label:** ${dto.label}`,
      `**Corpus ID:** ${corpusId}`,
      dto.fixtureId ? `**Fixture:** ${dto.fixtureId}` : null,
      dto.mode ? `**Mode:** ${dto.mode}` : null,
      dto.reason ? `**Reason:** ${dto.reason}` : null,
      '',
      dto.prompt ? `### Prompt\n\`\`\`\n${dto.prompt.slice(0, 500)}\n\`\`\`` : null,
      dto.transcript
        ? `### Transcript (first 500 chars)\n\`\`\`\n${dto.transcript.slice(0, 500)}\n\`\`\``
        : null,
      dto.result
        ? `### Generated GraphIR\n\`\`\`json\n${JSON.stringify(dto.result, null, 2).slice(0, 1000)}\n\`\`\``
        : null,
    ]
      .filter(Boolean)
      .join('\n');

    const encodedProject = encodeURIComponent(this.gitlabProjectId);
    const url = `https://git.data-sketchers.dev/api/v4/projects/${encodedProject}/issues`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'PRIVATE-TOKEN': this.gitlabToken!,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title,
        description: body,
        labels: labels.join(','),
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`GitLab API ${res.status}: ${text}`);
    }

    const data = await res.json();
    this.logger.log(`[bug-capture] GitLab issue created: ${data.web_url}`);
    return data.web_url;
  }

  private async sendTelegramNotification(dto: BugCaptureDto, corpusId: string): Promise<boolean> {
    const text = [
      `🐛 *LLM Regression Report*`,
      `Label: \`${dto.label}\``,
      `Corpus: \`${corpusId}\``,
      dto.fixtureId ? `Fixture: \`${dto.fixtureId}\`` : null,
      dto.mode ? `Mode: \`${dto.mode}\`` : null,
      dto.reason ? `Reason: ${dto.reason}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const url = `https://api.telegram.org/bot${this.telegramBotToken}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: this.telegramChatId,
        text,
        parse_mode: 'Markdown',
      }),
    });

    if (!res.ok) {
      this.logger.warn(`[bug-capture] Telegram send failed: ${res.status}`);
      return false;
    }

    this.logger.log(`[bug-capture] Telegram notification sent`);
    return true;
  }
}
