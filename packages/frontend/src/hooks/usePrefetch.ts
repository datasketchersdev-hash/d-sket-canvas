/**
 * usePrefetch Hook
 * Sprint 10: Route prefetching and resource preloading
 */

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Prefetch priority levels
 */
export type PrefetchPriority = 'critical' | 'high' | 'medium' | 'low';

/**
 * Resource type for prefetching
 */
export type ResourceType = 'document' | 'script' | 'style' | 'image' | 'font';

/**
 * Prefetch options
 */
interface PrefetchOptions {
  /** Priority of the prefetch */
  priority?: PrefetchPriority;
  /** Type of resource */
  as?: ResourceType;
  /** Crossorigin attribute */
  crossOrigin?: 'anonymous' | 'use-credentials';
}


/**
 * Set of already prefetched URLs
 */
const prefetchedUrls = new Set<string>();
const dnsPrefetchedOrigins = new Set<string>();

/**
 * Create a prefetch link element
 */
function createPrefetchLink(href: string, options: PrefetchOptions = {}): HTMLLinkElement | null {
  if (typeof document === 'undefined' || prefetchedUrls.has(href)) {
    return null;
  }

  const link = document.createElement('link');
  link.rel = 'prefetch';
  link.href = href;

  if (options.as) {
    link.as = options.as;
  }

  if (options.crossOrigin) {
    link.crossOrigin = options.crossOrigin;
  }

  // Add priority hint if supported
  if (options.priority && 'fetchPriority' in link) {
    const priorityMap: Record<PrefetchPriority, 'high' | 'auto' | 'low'> = {
      critical: 'high',
      high: 'high',
      medium: 'auto',
      low: 'low',
    };
    (link as HTMLLinkElement & { fetchPriority?: 'high' | 'auto' | 'low' }).fetchPriority = priorityMap[options.priority];
  }

  return link;
}

/**
 * Prefetch a URL
 * @returns 삽입된 link element (이미 존재하면 null)
 */
export function prefetch(url: string, options: PrefetchOptions = {}): HTMLLinkElement | null {
  if (prefetchedUrls.has(url)) return null;

  const link = createPrefetchLink(url, options);
  if (link) {
    document.head.appendChild(link);
    prefetchedUrls.add(url);
    return link;
  }
  return null;
}

/**
 * Preload a critical resource
 */
export function preload(url: string, options: Omit<PrefetchOptions, 'priority'> & { as: ResourceType }): void {
  if (typeof document === 'undefined') return;

  const existing = document.querySelector(`link[rel="preload"][href="${url}"]`);
  if (existing) return;

  const link = document.createElement('link');
  link.rel = 'preload';
  link.href = url;
  link.as = options.as;

  if (options.crossOrigin) {
    link.crossOrigin = options.crossOrigin;
  }

  document.head.appendChild(link);
}

/**
 * DNS prefetch for an origin
 */
export function dnsPrefetch(origin: string): void {
  if (typeof document === 'undefined' || dnsPrefetchedOrigins.has(origin)) return;

  const link = document.createElement('link');
  link.rel = 'dns-prefetch';
  link.href = origin;

  document.head.appendChild(link);
  dnsPrefetchedOrigins.add(origin);
}

/**
 * Preconnect to an origin (DNS + TCP + TLS)
 */
export function preconnect(origin: string, crossOrigin?: 'anonymous' | 'use-credentials'): void {
  if (typeof document === 'undefined') return;

  const existing = document.querySelector(`link[rel="preconnect"][href="${origin}"]`);
  if (existing) return;

  const link = document.createElement('link');
  link.rel = 'preconnect';
  link.href = origin;

  if (crossOrigin) {
    link.crossOrigin = crossOrigin;
  }

  document.head.appendChild(link);
}

/**
 * Hook to prefetch a route on hover/focus
 */
export function usePrefetchRoute(route: string): {
  onMouseEnter: () => void;
  onFocus: () => void;
} {
  const timeoutRef = useRef<number | null>(null);

  const startPrefetch = useCallback(() => {
    // Small delay to avoid prefetching on accidental hovers
    timeoutRef.current = window.setTimeout(() => {
      prefetch(route, { priority: 'medium', as: 'document' });
    }, 100);
  }, [route]);

  const cancelPrefetch = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return cancelPrefetch;
  }, [cancelPrefetch]);

  return {
    onMouseEnter: startPrefetch,
    onFocus: startPrefetch,
  };
}

/**
 * Hook to prefetch data for a route
 */
export function usePrefetchData<T>(
  fetchFn: () => Promise<T>,
  options: {
    enabled?: boolean;
    staleTime?: number;
  } = {}
): {
  prefetch: () => void;
  data: T | null;
  isLoading: boolean;
  error: Error | null;
} {
  const { enabled = true, staleTime = 5 * 60 * 1000 } = options;
  const [data, setData] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const cacheRef = useRef<{ data: T; timestamp: number } | null>(null);
  // #692: abort in-flight fetch on unmount or new call to prevent stale setState
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const doPrefetch = useCallback(async () => {
    if (!enabled) return;

    // Cancel any in-flight request before starting a new one
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Check cache
    if (cacheRef.current) {
      const isStale = Date.now() - cacheRef.current.timestamp > staleTime;
      if (!isStale) {
        setData(cacheRef.current.data);
        return;
      }
    }

    setIsLoading(true);
    setError(null);

    try {
      const result = await fetchFn();
      if (controller.signal.aborted) return;
      cacheRef.current = { data: result, timestamp: Date.now() };
      setData(result);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err : new Error('Prefetch failed'));
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  }, [enabled, fetchFn, staleTime]);

  return {
    prefetch: doPrefetch,
    data,
    isLoading,
    error,
  };
}

/**
 * Hook to set up DNS prefetching for external resources
 */
export function useDNSPrefetch(origins: string[]): void {
  useEffect(() => {
    // #700: track inserted links for removal on cleanup
    const insertedLinks: HTMLLinkElement[] = [];
    origins.forEach((origin) => {
      if (typeof document === 'undefined' || dnsPrefetchedOrigins.has(origin)) return;
      const link = document.createElement('link');
      link.rel = 'dns-prefetch';
      link.href = origin;
      document.head.appendChild(link);
      dnsPrefetchedOrigins.add(origin);
      insertedLinks.push(link);
    });
    return () => {
      insertedLinks.forEach((link) => {
        link.parentNode?.removeChild(link);
        dnsPrefetchedOrigins.delete(link.href);
      });
    };
  }, [origins]);
}

/**
 * Hook to preconnect to external origins
 */
export function usePreconnect(
  origins: Array<{ url: string; crossOrigin?: 'anonymous' | 'use-credentials' }>
): void {
  useEffect(() => {
    // #700: track inserted links for removal on cleanup
    const insertedLinks: HTMLLinkElement[] = [];
    origins.forEach(({ url, crossOrigin }) => {
      if (typeof document === 'undefined') return;
      const existing = document.querySelector(`link[rel="preconnect"][href="${url}"]`);
      if (existing) return;
      const link = document.createElement('link');
      link.rel = 'preconnect';
      link.href = url;
      if (crossOrigin) link.crossOrigin = crossOrigin;
      document.head.appendChild(link);
      insertedLinks.push(link);
    });
    return () => {
      insertedLinks.forEach((link) => link.parentNode?.removeChild(link));
    };
  }, [origins]);
}

/**
 * Hook to prefetch multiple routes with priority
 */
export function usePrefetchRoutes(
  routes: Array<{ path: string; priority: PrefetchPriority }>
): void {
  useEffect(() => {
    // Sort by priority
    const sortedRoutes = [...routes].sort((a, b) => {
      const priorityOrder: Record<PrefetchPriority, number> = {
        critical: 0,
        high: 1,
        medium: 2,
        low: 3,
      };
      return priorityOrder[a.priority] - priorityOrder[b.priority];
    });

    // Prefetch in order with small delays for lower priorities
    const timers: ReturnType<typeof setTimeout>[] = [];
    const insertedLinks: HTMLLinkElement[] = [];

    sortedRoutes.forEach((route, index) => {
      const delay = index * 100; // Stagger prefetches
      timers.push(setTimeout(() => {
        const link = prefetch(route.path, { priority: route.priority, as: 'document' });
        if (link) insertedLinks.push(link);
      }, delay));
    });

    return () => {
      timers.forEach(clearTimeout);
      // 삽입된 prefetch link를 DOM에서 제거하여 누적 방지
      insertedLinks.forEach((link) => link.parentNode?.removeChild(link));
      insertedLinks.forEach((link) => prefetchedUrls.delete(link.href));
    };
  }, [routes]);
}

/**
 * Hook to prefetch on idle
 */
export function usePrefetchOnIdle(urls: string[]): void {
  useEffect(() => {
    const insertedLinks: HTMLLinkElement[] = [];

    const doPrefetch = () => {
      urls.forEach((url) => {
        const link = prefetch(url, { priority: 'low' });
        if (link) insertedLinks.push(link);
      });
    };

    const cleanup = () => {
      insertedLinks.forEach((link) => link.parentNode?.removeChild(link));
      insertedLinks.forEach((link) => prefetchedUrls.delete(link.href));
    };

    if (typeof requestIdleCallback === 'undefined') {
      // Fallback for browsers without requestIdleCallback
      const timeout = setTimeout(doPrefetch, 2000);
      return () => { clearTimeout(timeout); cleanup(); };
    }

    const handle = requestIdleCallback(doPrefetch, { timeout: 5000 });

    return () => { cancelIdleCallback(handle); cleanup(); };
  }, [urls]);
}

/**
 * Hook to preload critical assets
 */
export function usePreloadCriticalAssets(
  assets: Array<{ url: string; as: ResourceType; crossOrigin?: 'anonymous' | 'use-credentials' }>
): void {
  useEffect(() => {
    // #700: track inserted links for removal on cleanup
    const insertedLinks: HTMLLinkElement[] = [];
    assets.forEach(({ url, as, crossOrigin }) => {
      if (typeof document === 'undefined') return;
      const existing = document.querySelector(`link[rel="preload"][href="${url}"]`);
      if (existing) return;
      const link = document.createElement('link');
      link.rel = 'preload';
      link.href = url;
      link.as = as;
      if (crossOrigin) link.crossOrigin = crossOrigin;
      document.head.appendChild(link);
      insertedLinks.push(link);
    });
    return () => {
      insertedLinks.forEach((link) => link.parentNode?.removeChild(link));
    };
  }, [assets]);
}

/**
 * Create prefetch handlers for a link
 * Use this with your existing link components
 *
 * @example
 * const { onMouseEnter, onFocus } = usePrefetchRoute('/dashboard');
 * <Link to="/dashboard" onMouseEnter={onMouseEnter} onFocus={onFocus}>Dashboard</Link>
 */
export function createPrefetchHandlers(href: string): {
  onMouseEnter: () => void;
  onFocus: () => void;
  onMouseLeave: () => void;
  onBlur: () => void;
} {
  // #695: track timeout so hover/focus cancel can clear it (window.setTimeout returns number)
  let timeoutId: number | null = null;

  const startPrefetch = () => {
    if (timeoutId !== null) clearTimeout(timeoutId);
    timeoutId = window.setTimeout(() => {
      timeoutId = null;
      prefetch(href, { priority: 'medium', as: 'document' });
    }, 100);
  };

  const cancelPrefetch = () => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  };

  return {
    onMouseEnter: startPrefetch,
    onFocus: startPrefetch,
    onMouseLeave: cancelPrefetch,
    onBlur: cancelPrefetch,
  };
}

/**
 * Check if a URL has been prefetched
 */
export function isPrefetched(url: string): boolean {
  return prefetchedUrls.has(url);
}

/**
 * Clear prefetch cache
 */
export function clearPrefetchCache(): void {
  prefetchedUrls.clear();
  dnsPrefetchedOrigins.clear();
}

export default usePrefetchRoute;
