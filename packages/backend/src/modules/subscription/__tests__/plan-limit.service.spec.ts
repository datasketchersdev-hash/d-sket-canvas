import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { PlanLimitService } from '../plan-limit.service';
import { Subscription } from '../../../entities';

describe('PlanLimitService', () => {
  let service: PlanLimitService;

  const mockQb = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
  };

  const mockSubscriptionRepo = {
    createQueryBuilder: jest.fn().mockReturnValue(mockQb),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PlanLimitService,
        {
          provide: getRepositoryToken(Subscription),
          useValue: mockSubscriptionRepo,
        },
      ],
    }).compile();

    service = module.get<PlanLimitService>(PlanLimitService);
  });

  afterEach(() => jest.clearAllMocks());

  it('should return Free defaults when no active subscription', async () => {
    mockQb.getOne.mockResolvedValue(null);

    const features = await service.getFeatures('user-1');

    expect(features.maxWorkspaces).toBe(1);
    expect(features.maxCanvasesPerWorkspace).toBe(10);
    expect(features.maxTeamMembers).toBe(1);
    expect(features.maxStorageMb).toBe(100);
  });

  it('should return plan features from active subscription', async () => {
    mockQb.getOne.mockResolvedValue({
      plan: {
        type: 'pro',
        features: {
          maxWorkspaces: 5,
          maxCanvasesPerWorkspace: 100,
          maxTeamMembers: 5,
          maxStorageMb: 5000,
          monthlyCredits: 500,
          aiPriority: 5,
          realtimeCollaboration: true,
          versionHistory: true,
          historyRetentionDays: 30,
          exportEnabled: true,
          apiAccess: true,
          customBranding: false,
          prioritySupport: false,
          ssoEnabled: false,
        },
      },
    });

    const features = await service.getFeatures('user-1');

    expect(features.maxWorkspaces).toBe(5);
    expect(features.maxCanvasesPerWorkspace).toBe(100);
    expect(features.maxTeamMembers).toBe(5);
    expect(features.maxStorageMb).toBe(5000);
  });

  it('should return -1 (unlimited) for enterprise features', async () => {
    mockQb.getOne.mockResolvedValue({
      plan: {
        type: 'enterprise',
        features: {
          maxWorkspaces: -1,
          maxCanvasesPerWorkspace: -1,
          maxTeamMembers: -1,
          maxStorageMb: 50000,
          monthlyCredits: 2000,
          aiPriority: 10,
          realtimeCollaboration: true,
          versionHistory: true,
          historyRetentionDays: 365,
          exportEnabled: true,
          apiAccess: true,
          customBranding: true,
          prioritySupport: true,
          ssoEnabled: true,
        },
      },
    });

    const features = await service.getFeatures('user-1');

    expect(features.maxWorkspaces).toBe(-1);
    expect(features.maxCanvasesPerWorkspace).toBe(-1);
    expect(features.maxTeamMembers).toBe(-1);
  });
});
