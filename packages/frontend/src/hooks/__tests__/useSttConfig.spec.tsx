import { vi, describe, it, expect, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSttConfig } from '../useSttConfig';
import * as api from '@/lib/api/stt-config';
import React from 'react';

vi.mock('@/lib/api/stt-config');
const mockedFetch = api.fetchSttConfig as unknown as ReturnType<typeof vi.fn>;

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe('useSttConfig', () => {
  beforeEach(() => mockedFetch.mockReset());

  it('fetches config once and exposes data', async () => {
    mockedFetch.mockResolvedValue({
      wsUrl: 'wss://stt.example.com/ws/stt',
      provider: 'canvas-stt-ws',
      fallbackProviders: [],
      chunkSeconds: 0,
      restFallbackEnabled: true,
    });

    const { result } = renderHook(() => useSttConfig(), { wrapper: makeWrapper() });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.wsUrl).toBe('wss://stt.example.com/ws/stt');
    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });
});
