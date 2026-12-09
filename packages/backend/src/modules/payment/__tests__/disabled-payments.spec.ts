import { ConfigService } from '@nestjs/config';
import { InternalServerErrorException, ServiceUnavailableException } from '@nestjs/common';
import { TossPaymentsService } from '../tosspayments.service';

const config = (values: Record<string, string | boolean>) =>
  ({
    get: (key: string, fallback?: string | boolean) => (key in values ? values[key] : fallback),
  }) as unknown as ConfigService;

describe('Explicitly disabled pilot payments', () => {
  it('keeps the production fail-fast gate when payments are enabled', () => {
    expect(() => new TossPaymentsService(config({ NODE_ENV: 'production' }))).toThrow(
      InternalServerErrorException,
    );
  });
  it.each([false, 'false'])(
    'boots but never calls the payment provider when explicitly disabled',
    async disabled => {
      const fetchMock = jest
        .spyOn(globalThis, 'fetch')
        .mockRejectedValue(new Error('Network must not be reached'));
      const service = new TossPaymentsService(
        config({
          NODE_ENV: 'production',
          PAYMENTS_ENABLED: disabled,
          TOSSPAYMENTS_SECRET_KEY: 'synthetic-secret',
          TOSSPAYMENTS_CLIENT_KEY: 'synthetic-client',
        }),
      );
      expect(() => service.getClientKey()).toThrow(ServiceUnavailableException);
      await expect(
        service.confirmPayment('synthetic-key', 'synthetic-order', 100),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(fetchMock).not.toHaveBeenCalled();
      fetchMock.mockRestore();
    },
  );
});
