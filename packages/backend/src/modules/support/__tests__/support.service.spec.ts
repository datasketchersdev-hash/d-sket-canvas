import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { SupportService } from '../support.service';

describe('SupportService', () => {
  function buildService(envMap: Record<string, string>): Promise<SupportService> {
    return Test.createTestingModule({
      providers: [
        SupportService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, fallback?: string): string => {
              return envMap[key] ?? fallback ?? '';
            }),
          },
        },
      ],
    })
      .compile()
      .then((module: TestingModule) => module.get<SupportService>(SupportService));
  }

  it('should return enabled: true when both propertyId and widgetId are set', async () => {
    const service = await buildService({
      TAWK_PROPERTY_ID: '5f1234abc567890def123456',
      TAWK_WIDGET_ID: '1ab2c3d4e',
    });

    const config = service.getConfig();

    expect(config.propertyId).toBe('5f1234abc567890def123456');
    expect(config.widgetId).toBe('1ab2c3d4e');
    expect(config.enabled).toBe(true);
  });

  it('should return enabled: false and empty strings when propertyId is missing', async () => {
    const service = await buildService({
      TAWK_WIDGET_ID: '1ab2c3d4e',
    });

    const config = service.getConfig();

    expect(config.propertyId).toBe('');
    expect(config.widgetId).toBe('1ab2c3d4e');
    expect(config.enabled).toBe(false);
  });

  it('should return enabled: false and empty strings when widgetId is missing', async () => {
    const service = await buildService({
      TAWK_PROPERTY_ID: '5f1234abc567890def123456',
    });

    const config = service.getConfig();

    expect(config.propertyId).toBe('5f1234abc567890def123456');
    expect(config.widgetId).toBe('');
    expect(config.enabled).toBe(false);
  });

  it('should return enabled: false and empty strings when both values are missing', async () => {
    const service = await buildService({});

    const config = service.getConfig();

    expect(config.propertyId).toBe('');
    expect(config.widgetId).toBe('');
    expect(config.enabled).toBe(false);
  });
});
