import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

/**
 * EncryptionService
 *
 * AES-256-GCM symmetric encryption for storing user API keys at rest.
 * Key is loaded from `AI_ENCRYPTION_KEY` env var (32-byte hex = 64 chars).
 *
 * Encrypted format: base64(iv):base64(authTag):base64(ciphertext)
 *
 * Infrastructure note: AI_ENCRYPTION_KEY is injected from k8s secret
 * `d-sket-canvas-secrets.ai-encryption-key` via values.yaml secretEnv.
 */
@Injectable()
export class EncryptionService {
  private readonly logger = new Logger(EncryptionService.name);
  private readonly key: Buffer;

  constructor(private readonly configService: ConfigService) {
    const hexKey = this.configService.get<string>('AI_ENCRYPTION_KEY');
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');

    if (hexKey && hexKey.length === 64) {
      this.key = Buffer.from(hexKey, 'hex');
      this.logger.log('EncryptionService: loaded AI_ENCRYPTION_KEY from environment');
    } else if (nodeEnv === 'production') {
      // #81: Production MUST have a valid encryption key
      throw new Error(
        'FATAL: AI_ENCRYPTION_KEY is not set or invalid in production. ' +
          'Set a 64-character hex key (32 bytes) via environment or K8s secret.',
      );
    } else {
      // Dev/test fallback only
      this.logger.warn(
        `AI_ENCRYPTION_KEY not set (${nodeEnv}) — using insecure fallback key. Do NOT use in production.`,
      );
      this.key = Buffer.alloc(32, 'dev_fallback_key_do_not_use_prod');
    }
  }

  /**
   * Encrypt a plaintext string.
   * @returns `base64(iv):base64(authTag):base64(ciphertext)`
   */
  encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return [iv.toString('base64'), authTag.toString('base64'), encrypted.toString('base64')].join(
      ':',
    );
  }

  /**
   * Decrypt a value produced by `encrypt()`.
   * @param encryptedData `base64(iv):base64(authTag):base64(ciphertext)`
   */
  decrypt(encryptedData: string): string {
    const [ivB64, authTagB64, ciphertextB64] = encryptedData.split(':');
    if (!ivB64 || !authTagB64 || !ciphertextB64) {
      throw new Error('Invalid encrypted payload');
    }

    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(authTagB64, 'base64');
    const ciphertext = Buffer.from(ciphertextB64, 'base64');

    const decipher = crypto.createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  }
}
