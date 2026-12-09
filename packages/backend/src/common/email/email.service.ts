/**
 * EmailService (#30)
 *
 * Nodemailer-based email service with Handlebars template rendering.
 * Supports multi-language templates (ko/en/ja) based on user profile.
 *
 * SMTP config via environment:
 *   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import * as Handlebars from 'handlebars';
import * as fs from 'fs';
import * as path from 'path';

export type EmailLanguage = 'ko' | 'en' | 'ja' | 'zh';
export type EmailTemplate = 'invitation' | 'password-reset';

interface SendEmailOptions {
  to: string;
  template: EmailTemplate;
  language?: EmailLanguage;
  context: Record<string, string | number | boolean>;
}

interface CompiledTemplate {
  subject: string;
  html: Handlebars.TemplateDelegate;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transporter: Transporter | null;
  private readonly fromAddress: string;
  private readonly templateCache = new Map<string, CompiledTemplate>();
  private readonly templateDir: string;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('SMTP_HOST');
    const port = this.configService.get<number>('SMTP_PORT', 587);
    const user = this.configService.get<string>('SMTP_USER');
    const pass = this.configService.get<string>('SMTP_PASS');
    this.fromAddress = this.configService.get<string>('SMTP_FROM', 'noreply@d-sket.io');

    this.templateDir = path.join(__dirname, 'templates');

    if (host && user && pass) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
      this.logger.log(`EmailService configured: ${host}:${port}`);
    } else {
      this.transporter = null;
      this.logger.warn(
        'EmailService not configured: SMTP_HOST/USER/PASS missing — emails will be logged only',
      );
    }
  }

  /**
   * Send a templated email.
   * Falls back to console logging when SMTP is not configured.
   */
  async send(options: SendEmailOptions): Promise<boolean> {
    const { to, template, language = 'ko', context } = options;

    const compiled = this.getTemplate(template, language);
    if (!compiled) {
      this.logger.error(`Template not found: ${template}/${language}`);
      return false;
    }

    const html = compiled.html(context);
    const subject = this.interpolateSubject(compiled.subject, context);

    if (!this.transporter) {
      this.logger.log(
        `[DRY RUN] Email to=${to} subject="${subject}" template=${template}/${language}`,
      );
      this.logger.debug(`[DRY RUN] HTML preview:\n${html.slice(0, 500)}...`);
      return true;
    }

    try {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to,
        subject,
        html,
      });
      this.logger.log(`Email sent: to=${to} template=${template}/${language}`);
      return true;
    } catch (err) {
      this.logger.error(`Email send failed: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  /**
   * Send invitation email.
   */
  async sendInvitation(params: {
    to: string;
    inviterName: string;
    canvasName: string;
    inviteUrl: string;
    language?: EmailLanguage;
  }): Promise<boolean> {
    return this.send({
      to: params.to,
      template: 'invitation',
      ...(params.language ? { language: params.language } : {}),
      context: {
        inviterName: params.inviterName,
        canvasName: params.canvasName,
        inviteUrl: params.inviteUrl,
      },
    });
  }

  /**
   * Send password reset email.
   */
  async sendPasswordReset(params: {
    to: string;
    userName: string;
    resetUrl: string;
    expiresInMinutes: number;
    language?: EmailLanguage;
  }): Promise<boolean> {
    return this.send({
      to: params.to,
      template: 'password-reset',
      ...(params.language ? { language: params.language } : {}),
      context: {
        userName: params.userName,
        resetUrl: params.resetUrl,
        expiresInMinutes: params.expiresInMinutes,
      },
    });
  }

  // ========================================================================
  // Template management
  // ========================================================================

  private getTemplate(template: EmailTemplate, language: EmailLanguage): CompiledTemplate | null {
    const key = `${language}/${template}`;
    if (this.templateCache.has(key)) return this.templateCache.get(key)!;

    // Try requested language → fallback to 'en' → fallback to 'ko'
    for (const lang of [language, 'en', 'ko'] as EmailLanguage[]) {
      const filePath = path.join(this.templateDir, lang, `${template}.hbs`);
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const compiled = this.compileTemplate(raw);
        this.templateCache.set(key, compiled);
        return compiled;
      }
    }

    return null;
  }

  private compileTemplate(raw: string): CompiledTemplate {
    // First line = subject, rest = HTML body
    const lines = raw.split('\n');
    const subjectLine = (lines[0] ?? '').replace(/^#\s*/, '').trim();
    const bodyHtml = lines.slice(1).join('\n').trim();

    return {
      subject: subjectLine,
      html: Handlebars.compile(bodyHtml),
    };
  }

  private interpolateSubject(
    subject: string,
    context: Record<string, string | number | boolean>,
  ): string {
    return subject.replace(/\{\{(\w+)\}\}/g, (_, key) => String(context[key] ?? ''));
  }
}
