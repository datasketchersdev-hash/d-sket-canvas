import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import { RedisConfigService } from '../../../common/config/redis.config';
import { AUTH_USER_REPOSITORY } from '../repositories';
import { JwtStrategy } from '../strategies/jwt.strategy';
import { blacklistKey } from '../token-revocation';

describe('JWT session revocation', () => {
  const user = { id: 'user-1' };
  const payload = { sub: user.id, email: 'test@example.com' };
  const exists = jest.fn();
  const findOne = jest.fn();
  let strategy: JwtStrategy;

  beforeEach(async () => {
    exists.mockReset();
    findOne.mockReset().mockResolvedValue(user);
    const module = await Test.createTestingModule({
      providers: [
        JwtStrategy,
        { provide: ConfigService, useValue: { get: () => 'test-only-secret' } },
        { provide: RedisConfigService, useValue: { getClient: () => ({ exists }) } },
        { provide: AUTH_USER_REPOSITORY, useValue: { findOne } },
      ],
    }).compile();
    strategy = module.get(JwtStrategy);
  });

  it('uses the bearer header when both token sources are present', async () => {
    exists.mockResolvedValue(0);
    const req = { headers: { authorization: 'Bearer current' }, query: { token: 'other' } } as unknown as Request;
    await expect(strategy.validate(req, payload)).resolves.toBe(user);
    expect(exists).toHaveBeenCalledWith(blacklistKey('current'));
  });

  it('checks an EventSource query token before loading the user', async () => {
    exists.mockResolvedValue(1);
    const req = { headers: {}, query: { token: 'signed-out' } } as unknown as Request;
    await expect(strategy.validate(req, payload)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(exists).toHaveBeenCalledWith(blacklistKey('signed-out'));
    expect(findOne).not.toHaveBeenCalled();
  });
});
