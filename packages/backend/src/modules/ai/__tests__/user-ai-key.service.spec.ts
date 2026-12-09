import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { UserAiKeyService } from '../services/user-ai-key.service';
import { EncryptionService } from '../services/encryption.service';
import { UserAiKey, AiProvider } from '../../../entities/user-ai-key.entity';

/**
 * UserAiKeyService + EncryptionService Unit Tests — TEST-BYOK-001
 *
 * 검증 시나리오:
 * EncryptionService:
 *   1. encrypt/decrypt round-trip 정상 동작
 *   2. dev fallback key 경고 (AI_ENCRYPTION_KEY 미설정)
 *   3. 실제 64-char hex key로 encrypt/decrypt
 *   (추가) 4. 동일 평문 → 매번 다른 암호문 (랜덤 IV)
 *   (추가) 5. 짧은 key → dev fallback 사용
 *
 * UserAiKeyService:
 *   6. upsertKey — 신규 키 생성
 *   7. upsertKey — 기존 키 업데이트 (update() 경로)
 *   8. upsertKey — Anthropic OAuth 토큰 차단 (sk-ant-oat 접두사)
 *   9. upsertKey — validateApiKey 실패 → BadRequestException 전파
 *   10. getKeys — 키 목록 + 마스킹 확인 (앞 8자 + ****)
 *   11. deleteKey — 정상 삭제
 *   12. deleteKey — 키 없을 때 NotFoundException
 *   13. getDecryptedKey — 존재하는 키 복호화
 *   14. getDecryptedKey — 없는 키 → null
 *   15. hasKey — 있음
 *   16. hasKey — 없음
 *   17. hasKey — provider 필터
 */

// ---------------------------------------------------------------------------
// EncryptionService Tests
// ---------------------------------------------------------------------------
describe('EncryptionService', () => {
  let service: EncryptionService;
  let configService: jest.Mocked<ConfigService>;

  beforeEach(async () => {
    configService = {
      get: jest.fn(),
    } as unknown as jest.Mocked<ConfigService>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [EncryptionService, { provide: ConfigService, useValue: configService }],
    }).compile();

    service = module.get<EncryptionService>(EncryptionService);
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('should encrypt and decrypt round-trip with dev fallback key', () => {
    // No env key set → fallback
    configService.get.mockReturnValue(undefined);

    // Re-create service with no key
    const enc = new EncryptionService(configService);
    const plaintext = 'sk-ant-api03-test-key-12345';
    const encrypted = enc.encrypt(plaintext);

    expect(encrypted).toContain(':'); // format: iv:authTag:ciphertext
    const parts = encrypted.split(':');
    expect(parts).toHaveLength(3);

    const decrypted = enc.decrypt(encrypted);
    expect(decrypted).toBe(plaintext);
  });

  it('should encrypt and decrypt with a valid 32-byte hex key', () => {
    const hexKey = 'a'.repeat(64); // 32 bytes as hex
    configService.get.mockReturnValue(hexKey);

    const enc = new EncryptionService(configService);
    const plaintext = 'sk-test-openai-key-hello-world';

    const encrypted = enc.encrypt(plaintext);
    const decrypted = enc.decrypt(encrypted);

    expect(decrypted).toBe(plaintext);
  });

  it('should produce different ciphertext for the same plaintext (random IV)', () => {
    configService.get.mockReturnValue('b'.repeat(64));
    const enc = new EncryptionService(configService);
    const plaintext = 'same-key-value';

    const e1 = enc.encrypt(plaintext);
    const e2 = enc.encrypt(plaintext);

    // Same plaintext → different ciphertext (different IV each time)
    expect(e1).not.toBe(e2);
    // But both decrypt to the same value
    expect(enc.decrypt(e1)).toBe(plaintext);
    expect(enc.decrypt(e2)).toBe(plaintext);
  });

  it('should use dev fallback key when AI_ENCRYPTION_KEY is too short', () => {
    configService.get.mockReturnValue('short-key');
    const enc = new EncryptionService(configService);
    const plaintext = 'test';
    expect(enc.decrypt(enc.encrypt(plaintext))).toBe(plaintext);
  });
});

// ---------------------------------------------------------------------------
// UserAiKeyService Tests
// ---------------------------------------------------------------------------
describe('UserAiKeyService', () => {
  let service: UserAiKeyService;
  let encryptionService: EncryptionService;
  let userAiKeyRepository: {
    findOne: jest.Mock;
    find: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };

  // Minimal real EncryptionService with dev fallback (no DB interaction)
  const makeRealEncryptionService = () => {
    const cfgSvc = { get: jest.fn().mockReturnValue(undefined) } as unknown as ConfigService;
    return new EncryptionService(cfgSvc);
  };

  const baseKey = (overrides: Partial<UserAiKey> = {}): UserAiKey => ({
    id: 'key-uuid-1',
    userId: 'user-1',
    provider: 'anthropic' as AiProvider,
    encryptedKey: '',
    isActive: true,
    priority: 0,
    cooldownSeconds: 0,
    createdAt: new Date('2026-01-01'),
    ...overrides,
  });

  beforeEach(async () => {
    encryptionService = makeRealEncryptionService();

    // Pre-encrypt a known value so we can set it on mock records
    const preEncrypted = encryptionService.encrypt('sk-ant-api03-testkey1');

    userAiKeyRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };

    // Default: no existing key
    userAiKeyRepository.findOne.mockResolvedValue(null);
    userAiKeyRepository.find.mockResolvedValue([]);
    userAiKeyRepository.count.mockResolvedValue(0);
    userAiKeyRepository.create.mockImplementation(data => ({ ...data }));
    userAiKeyRepository.save.mockImplementation(async entity => ({
      id: 'new-key-uuid',
      createdAt: new Date(),
      ...entity,
    }));
    userAiKeyRepository.update.mockResolvedValue({ affected: 1 });
    userAiKeyRepository.delete.mockResolvedValue({ affected: 1 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserAiKeyService,
        { provide: EncryptionService, useValue: encryptionService },
        { provide: getRepositoryToken(UserAiKey), useValue: userAiKeyRepository },
      ],
    }).compile();

    service = module.get<UserAiKeyService>(UserAiKeyService);

    // validateApiKey makes real network calls — stub it out for all unit tests.
    // Individual tests override this spy to simulate validation failure.
    jest.spyOn(service as any, 'validateApiKey').mockResolvedValue(undefined);

    // Make findOne return the right thing after update for upsert-update path
    // We'll override per test as needed
    void preEncrypted;
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  // -------------------------------------------------------------------------
  // 4. upsertKey — 신규 생성
  // -------------------------------------------------------------------------
  it('should create a new key when none exists (upsert - insert path)', async () => {
    userAiKeyRepository.findOne.mockResolvedValue(null);

    const savedKey = {
      ...baseKey(),
      encryptedKey: encryptionService.encrypt('sk-ant-api03-newkey12345'),
    };
    userAiKeyRepository.save.mockResolvedValue(savedKey);

    const result = await service.upsertKey('user-1', 'anthropic', 'sk-ant-api03-newkey12345');

    expect(userAiKeyRepository.create).toHaveBeenCalledWith({
      userId: 'user-1',
      provider: 'anthropic',
      encryptedKey: expect.any(String),
      isActive: true,
    });
    expect(userAiKeyRepository.save).toHaveBeenCalled();
    expect(userAiKeyRepository.update).not.toHaveBeenCalled();

    expect(result.provider).toBe('anthropic');
    expect(result.maskedKey).toMatch(/^sk-ant-a/);
    expect(result.maskedKey).toContain('****');
  });

  // -------------------------------------------------------------------------
  // 8. upsertKey — Anthropic OAuth 토큰 차단
  // -------------------------------------------------------------------------
  it('should throw BadRequestException for Anthropic OAuth token (sk-ant-oat prefix)', async () => {
    await expect(
      service.upsertKey('user-1', 'anthropic', 'sk-ant-oat01-sometoken'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.upsertKey('user-1', 'anthropic', 'sk-ant-oat01-sometoken'),
    ).rejects.toThrow(/OAuth token/);
    // validateApiKey must NOT be called — rejection happens before the live ping
    expect((service as any).validateApiKey).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // 9. upsertKey — validateApiKey 실패 → BadRequestException 전파
  // -------------------------------------------------------------------------
  it('should propagate BadRequestException when validateApiKey rejects', async () => {
    const validationError = new BadRequestException(
      'API key validation failed for openai: 401 Unauthorized. Please check your key and try again.',
    );
    (service as any).validateApiKey.mockRejectedValue(validationError);

    await expect(service.upsertKey('user-1', 'openai', 'sk-invalid-key')).rejects.toThrow(
      BadRequestException,
    );

    // Key must NOT be persisted when validation fails
    expect(userAiKeyRepository.save).not.toHaveBeenCalled();
    expect(userAiKeyRepository.update).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // 7. upsertKey — 기존 키 업데이트 (update() 경로)
  // -------------------------------------------------------------------------
  it('should update existing key using update() + findOne() (upsert - update path)', async () => {
    const encryptedKey = encryptionService.encrypt('sk-ant-api03-updatedkey123');
    const existingKey = { ...baseKey(), encryptedKey };

    // First findOne → existing
    userAiKeyRepository.findOne
      .mockResolvedValueOnce(existingKey) // for the initial check
      .mockResolvedValueOnce({
        ...existingKey,
        encryptedKey: encryptionService.encrypt('sk-ant-api03-updatedkey123'),
      }); // after update()

    const result = await service.upsertKey('user-1', 'anthropic', 'sk-ant-api03-updatedkey123');

    expect(userAiKeyRepository.update).toHaveBeenCalledWith(
      { userId: 'user-1', provider: 'anthropic' },
      { encryptedKey: expect.any(String), isActive: true },
    );
    expect(userAiKeyRepository.save).not.toHaveBeenCalled();
    expect(result.provider).toBe('anthropic');
    expect(result.maskedKey).toContain('****');
  });

  // -------------------------------------------------------------------------
  // 6. getKeys — 마스킹 확인
  // -------------------------------------------------------------------------
  it('should return keys list with masked values (first 8 chars + ****)', async () => {
    const plainKey = 'sk-ant-api03-verylongkey9999';
    const encryptedKey = encryptionService.encrypt(plainKey);
    const keys = [
      { ...baseKey({ provider: 'anthropic' as AiProvider, encryptedKey }) },
      {
        ...baseKey({
          id: 'key-uuid-2',
          provider: 'openai' as AiProvider,
          encryptedKey: encryptionService.encrypt('sk-openai-abcdefgh12345'),
        }),
      },
    ];
    userAiKeyRepository.find.mockResolvedValue(keys);

    const result = await service.getKeys('user-1');

    expect(result).toHaveLength(2);
    // Anthropic key: 'sk-ant-ap' is first 8 chars of 'sk-ant-api03-verylongkey9999'
    expect(result[0].maskedKey).toBe('sk-ant-a****');
    expect(result[0].maskedKey).not.toContain('verylongkey');
    // OpenAI key
    expect(result[1].maskedKey).toBe('sk-opena****');
    expect(result[1].provider).toBe('openai');
  });

  it('should return empty array when user has no keys', async () => {
    userAiKeyRepository.find.mockResolvedValue([]);
    const result = await service.getKeys('user-1');
    expect(result).toEqual([]);
  });

  // -------------------------------------------------------------------------
  // 7. deleteKey — 정상 삭제
  // -------------------------------------------------------------------------
  it('should delete key for a given provider', async () => {
    userAiKeyRepository.findOne.mockResolvedValue({ ...baseKey() });

    await service.deleteKey('user-1', 'anthropic');

    expect(userAiKeyRepository.delete).toHaveBeenCalledWith({
      userId: 'user-1',
      provider: 'anthropic',
    });
  });

  // -------------------------------------------------------------------------
  // 8. deleteKey — 없는 키 → NotFoundException
  // -------------------------------------------------------------------------
  it('should throw NotFoundException when deleting a non-existent key', async () => {
    userAiKeyRepository.findOne.mockResolvedValue(null);

    await expect(service.deleteKey('user-1', 'openai')).rejects.toThrow(NotFoundException);
    expect(userAiKeyRepository.delete).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // 9. getDecryptedKey — 존재하는 키
  // -------------------------------------------------------------------------
  it('should return decrypted API key for an existing active key', async () => {
    const plainKey = 'sk-ant-api03-real-key-for-user';
    const encryptedKey = encryptionService.encrypt(plainKey);
    userAiKeyRepository.findOne.mockResolvedValue({ ...baseKey({ encryptedKey }) });

    const result = await service.getDecryptedKey('user-1', 'anthropic');

    expect(result).toBe(plainKey);
  });

  // -------------------------------------------------------------------------
  // 10. getDecryptedKey — 없는 키 → null
  // -------------------------------------------------------------------------
  it('should return null when no active key exists for provider', async () => {
    userAiKeyRepository.findOne.mockResolvedValue(null);

    const result = await service.getDecryptedKey('user-1', 'gemini');

    expect(result).toBeNull();
  });

  // -------------------------------------------------------------------------
  // 11. hasKey — 있음
  // -------------------------------------------------------------------------
  it('should return true when user has at least one active key', async () => {
    userAiKeyRepository.count.mockResolvedValue(1);

    const result = await service.hasKey('user-1');

    expect(result).toBe(true);
    expect(userAiKeyRepository.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'user-1', isActive: true }),
      }),
    );
  });

  // -------------------------------------------------------------------------
  // 12. hasKey — 없음
  // -------------------------------------------------------------------------
  it('should return false when user has no active keys', async () => {
    userAiKeyRepository.count.mockResolvedValue(0);

    const result = await service.hasKey('user-1');

    expect(result).toBe(false);
  });

  // -------------------------------------------------------------------------
  // 13. hasKey — provider 필터
  // -------------------------------------------------------------------------
  it('should filter by provider when provider is specified in hasKey', async () => {
    userAiKeyRepository.count.mockResolvedValue(0);

    const result = await service.hasKey('user-1', 'gemini');

    expect(result).toBe(false);
    expect(userAiKeyRepository.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'user-1', provider: 'gemini', isActive: true }),
      }),
    );
  });

  it('should return true for specific provider when key exists', async () => {
    userAiKeyRepository.count.mockResolvedValue(1);

    const result = await service.hasKey('user-1', 'openai');

    expect(result).toBe(true);
  });

  // -------------------------------------------------------------------------
  // 14. upsertKey — Anthropic OAuth 토큰 차단
  // -------------------------------------------------------------------------
  it('should reject Anthropic OAuth tokens (sk-ant-oat prefix)', async () => {
    await expect(
      service.upsertKey('user-1', 'anthropic', 'sk-ant-oat-some-oauth-token'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.upsertKey('user-1', 'anthropic', 'sk-ant-oat-some-oauth-token'),
    ).rejects.toThrow('OAuth tokens');
  });

  // -------------------------------------------------------------------------
  // 15. validateApiKey — 실패 시 BadRequestException
  // -------------------------------------------------------------------------
  it('should throw BadRequestException when API key validation fails', async () => {
    // Restore the real validateApiKey, then mock it to fail
    (service as any).validateApiKey = jest
      .fn()
      .mockRejectedValue(
        new BadRequestException('API key validation failed for anthropic: 401 unauthorized'),
      );

    await expect(
      service.upsertKey('user-1', 'anthropic', 'sk-ant-api03-invalid-key'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.upsertKey('user-1', 'anthropic', 'sk-ant-api03-invalid-key'),
    ).rejects.toThrow('validation failed');
  });

  // -------------------------------------------------------------------------
  // 16. validateApiKey — unknown provider는 validation skip
  // -------------------------------------------------------------------------
  it('should skip validation for unknown providers', async () => {
    // Restore real validateApiKey to test the unknown provider path
    jest.restoreAllMocks();

    // Re-spy without mock to test real code path for 'unknown'
    const validateSpy = jest.spyOn(service as any, 'validateApiKey');

    // Unknown provider should not throw (passes through)
    await (service as any).validateApiKey('unknown_provider', 'some-key');
    expect(validateSpy).toHaveBeenCalledWith('unknown_provider', 'some-key');
  });

  // -------------------------------------------------------------------------
  // 17. 마스킹 — 짧은 키는 '****'로 표시
  // -------------------------------------------------------------------------
  it('should mask short keys with just ****', async () => {
    const shortKey = 'abcdefg'; // 7 chars (< 8)
    const encryptedKey = encryptionService.encrypt(shortKey);
    userAiKeyRepository.find.mockResolvedValue([{ ...baseKey({ encryptedKey }) }]);

    const result = await service.getKeys('user-1');
    expect(result[0].maskedKey).toBe('****');
  });

  // -------------------------------------------------------------------------
  // 18. 암호화된 키가 손상된 경우 maskedKey 처리
  // -------------------------------------------------------------------------
  it('should handle corrupted encrypted key gracefully in getKeys', async () => {
    userAiKeyRepository.find.mockResolvedValue([
      { ...baseKey({ encryptedKey: 'corrupted:data:here' }) },
    ]);

    const result = await service.getKeys('user-1');
    // Should not throw, should return masked fallback
    expect(result).toHaveLength(1);
    expect(result[0].maskedKey).toBeDefined();
  });
});
