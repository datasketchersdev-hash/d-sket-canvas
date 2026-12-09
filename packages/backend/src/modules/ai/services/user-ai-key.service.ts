import { ConfigService } from '@nestjs/config';
import { operatorEndpoint, operatorFetch } from '../../../common/config/operator-endpoint';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { FindOptionsWhere } from 'typeorm';
import { UserAiKey, AiProvider } from '../../../entities/user-ai-key.entity';
import { EncryptionService } from './encryption.service';
import { AiKeyResponseDto } from '../dto/user-ai-key.dto';
import { AI_USER_AI_KEY_REPOSITORY, IAiUserAiKeyRepository } from '../repositories';

/**
 * UserAiKeyService
 *
 * CRUD operations for user-owned AI API keys (BYOK — Bring Your Own Key).
 *
 * Design notes:
 * - Unique constraint: (user_id, provider) — one key per provider per user
 * - Uses TypeORM update() + findOne() instead of save() to avoid nullable FK null-overwrite bug
 * - Keys are encrypted at rest via EncryptionService (AES-256-GCM)
 * - Public getKeys() masks keys to first 8 chars + "****"
 * - getDecryptedKey() is internal-only (for AI generation path)
 */
@Injectable()
export class UserAiKeyService {
  private readonly logger = new Logger(UserAiKeyService.name);

  constructor(
    @Inject(AI_USER_AI_KEY_REPOSITORY)
    private readonly userAiKeyRepository: IAiUserAiKeyRepository,
    private readonly encryptionService: EncryptionService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  /**
   * Register or update an API key for a provider.
   * If the user already has a key for this provider, it is updated; otherwise created.
   *
   * Validates the key via a real API ping before encrypting and persisting it.
   */
  async upsertKey(userId: string, provider: AiProvider, apiKey: string): Promise<AiKeyResponseDto> {
    // Anthropic OAuth 토큰 차단 (정책 위반)
    if (provider === 'anthropic' && apiKey.startsWith('sk-ant-oat')) {
      throw new BadRequestException(
        'Anthropic OAuth tokens (subscription-based) are not permitted. ' +
          'Please use an API key from console.anthropic.com instead.',
      );
    }

    // Validate key with a live API ping before storing
    await this.validateApiKey(provider, apiKey);

    const encryptedKey = this.encryptionService.encrypt(apiKey);

    const existing = await this.userAiKeyRepository.findOne({
      where: { userId, provider },
    });

    if (existing) {
      // update() avoids TypeORM save() nullable FK null-overwrite bug
      const updated = await this.userAiKeyRepository.update(existing.id, {
        encryptedKey,
        isActive: true,
      });
      this.logger.log(`BYOK key updated: userId=${userId} provider=${provider}`);
      return this.toResponseDto(updated);
    } else {
      const saved = await this.userAiKeyRepository.create({
        userId,
        provider,
        encryptedKey,
        isActive: true,
      });
      this.logger.log(`BYOK key created: userId=${userId} provider=${provider}`);
      return this.toResponseDto(saved);
    }
  }

  /**
   * List all API keys for a user (with masked key values).
   */
  async getKeys(userId: string): Promise<AiKeyResponseDto[]> {
    const keys = await this.userAiKeyRepository.findAll({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
    return keys.map(k => this.toResponseDto(k));
  }

  /**
   * Delete a specific provider's key for the user.
   * @throws NotFoundException if the key does not exist
   */
  async deleteKey(userId: string, provider: AiProvider): Promise<void> {
    const existing = await this.userAiKeyRepository.findOne({
      where: { userId, provider },
    });
    if (!existing) {
      throw new NotFoundException(`${provider} API 키를 찾을 수 없습니다.`);
    }
    await this.userAiKeyRepository.deleteBy({ userId, provider });
    this.logger.log(`BYOK key deleted: userId=${userId} provider=${provider}`);
  }

  /**
   * Return the decrypted API key for internal use (AI generation path only).
   * Returns null if no key exists for this provider.
   */
  async getDecryptedKey(userId: string, provider: AiProvider): Promise<string | null> {
    const record = await this.userAiKeyRepository.findOne({
      where: { userId, provider, isActive: true },
    });
    if (!record) {
      return null;
    }
    return this.encryptionService.decrypt(record.encryptedKey);
  }

  /**
   * Check whether the user has at least one active BYOK key.
   * If provider is specified, checks only that provider.
   * Used by AiUsageCapGuard for BYOK exemption.
   */
  async hasKey(userId: string, provider?: AiProvider): Promise<boolean> {
    const where: FindOptionsWhere<UserAiKey> = { userId, isActive: true };
    if (provider) {
      where['provider'] = provider;
    }
    const count = await this.userAiKeyRepository.count(where);
    return count > 0;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Validate an API key by making a minimal live API call.
   *
   * Each provider uses the cheapest / fastest endpoint available:
   *   - anthropic : messages.create with 1 max_token
   *   - openai    : models.list (no tokens consumed)
   *   - gemini    : generateText with 1 max output token via @ai-sdk/google
   *
   * Timeout is 10 seconds — long enough for slow regions, short enough to
   * keep the UX responsive.
   *
   * @throws BadRequestException if the key is rejected by the provider API.
   */
  private async validateApiKey(provider: AiProvider, apiKey: string): Promise<void> {
    const key = { anthropic: 'ANTHROPIC_BYOK_BASE_URL', openai: 'OPENAI_BYOK_BASE_URL', gemini: 'GEMINI_BYOK_BASE_URL' }[provider];
    const baseURL = key && operatorEndpoint(this.config?.get<string>(key));
    if (!baseURL) throw new BadRequestException('No operator-configured endpoint exists for this provider key');
    this.logger.debug(`Validating API key for provider: ${provider}`);

    try {
      switch (provider) {
        case 'anthropic': {
          const Anthropic = (await import('@anthropic-ai/sdk')).default;
          const client = new Anthropic({ apiKey, baseURL, timeout: 10000, fetch: operatorFetch });
          await client.messages.create({
            model: 'claude-haiku-4-5-20251001',
            max_tokens: 1,
            messages: [{ role: 'user', content: 'ping' }],
          });
          break;
        }

        case 'openai': {
          const OpenAI = (await import('openai')).default;
          const client = new OpenAI({ apiKey, baseURL, timeout: 10000, fetch: operatorFetch });
          await client.models.list();
          break;
        }

        case 'gemini': {
          const { createGoogleGenerativeAI } = await import('@ai-sdk/google');
          const { generateText } = await import('ai');
          const google = createGoogleGenerativeAI({ apiKey, baseURL, fetch: operatorFetch });
          const model = google('gemini-2.5-flash');
          await generateText({
            model,
            prompt: 'ping',
            maxOutputTokens: 1,
          });
          break;
        }

        default:
          // Unknown providers pass through without validation
          this.logger.warn(`validateApiKey: unknown provider "${provider}", skipping validation`);
          break;
      }

      this.logger.debug(`API key validation succeeded for provider: ${provider}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // #477: Log full provider error server-side for operator visibility
      this.logger.warn(`API key validation failed for provider "${provider}": ${message}`);

      // #463: Do not expose raw provider error messages (may contain API key hints, internal paths)
      // Map to a generic user-facing message based on common error patterns
      const lowerMsg = message.toLowerCase();
      let userMessage: string;
      if (
        lowerMsg.includes('401') ||
        lowerMsg.includes('unauthorized') ||
        lowerMsg.includes('invalid') ||
        lowerMsg.includes('api key')
      ) {
        userMessage = `${provider} API 키가 유효하지 않습니다. 키를 확인 후 다시 시도해 주세요.`;
      } else if (
        lowerMsg.includes('403') ||
        lowerMsg.includes('forbidden') ||
        lowerMsg.includes('permission')
      ) {
        userMessage = `${provider} API 키에 필요한 권한이 없습니다. 키 권한을 확인해 주세요.`;
      } else if (
        lowerMsg.includes('429') ||
        lowerMsg.includes('rate limit') ||
        lowerMsg.includes('quota')
      ) {
        userMessage = `${provider} API 사용량 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.`;
      } else if (
        lowerMsg.includes('timeout') ||
        lowerMsg.includes('network') ||
        lowerMsg.includes('connect')
      ) {
        userMessage = `${provider} API 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.`;
      } else {
        userMessage = `${provider} API 키 검증에 실패했습니다. 키를 확인 후 다시 시도해 주세요.`;
      }

      throw new BadRequestException(userMessage);
    }
  }

  private toResponseDto(key: UserAiKey): AiKeyResponseDto {
    let maskedKey: string;
    try {
      const plaintext = this.encryptionService.decrypt(key.encryptedKey);
      maskedKey = plaintext.length > 8 ? `${plaintext.slice(0, 8)}****` : '****';
    } catch {
      maskedKey = '****';
    }

    return {
      id: key.id,
      provider: key.provider,
      maskedKey,
      isActive: key.isActive,
      createdAt: key.createdAt,
    };
  }
}
