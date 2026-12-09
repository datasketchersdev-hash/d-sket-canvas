/**
 * Performance Monitoring Library
 * Sprint 10: Web Vitals tracking and performance measurement
 */

/**
 * Web Vital metric types
 */
export type MetricName = 'CLS' | 'FCP' | 'FID' | 'INP' | 'LCP' | 'TTFB';

/**
 * Web Vital metric data
 */
export interface MetricData {
  name: MetricName;
  value: number;
  rating: 'good' | 'needs-improvement' | 'poor';
  delta: number;
  id: string;
  navigationType: string;
}

/**
 * Performance mark data
 */
export interface MarkData {
  name: string;
  timestamp: number;
}

/**
 * Performance measure data
 */
export interface MeasureData {
  name: string;
  duration: number;
  startTime: number;
  endTime: number;
}

/**
 * Layout Shift Entry interface (extends PerformanceEntry)
 */
interface LayoutShiftEntry extends PerformanceEntry {
  hadRecentInput: boolean;
  value: number;
}

/**
 * Thresholds for Web Vitals ratings
 */
const THRESHOLDS: Record<MetricName, [number, number]> = {
  CLS: [0.1, 0.25],
  FCP: [1800, 3000],
  FID: [100, 300],
  INP: [200, 500],
  LCP: [2500, 4000],
  TTFB: [800, 1800],
};

/**
 * Get rating for a metric value
 */
function getRating(name: MetricName, value: number): 'good' | 'needs-improvement' | 'poor' {
  const [good, poor] = THRESHOLDS[name];
  if (value <= good) return 'good';
  if (value <= poor) return 'needs-improvement';
  return 'poor';
}

// #565: Re-use shared generateId from utils
import { generateId as _sharedGenId } from '@/lib/utils';
function generateId(): string {
  return `v${_sharedGenId()}`;
}

/**
 * Analytics reporter type
 */
export type AnalyticsReporter = (data: MetricData | MeasureData) => void;

/**
 * Global analytics reporter
 */
let analyticsReporter: AnalyticsReporter | null = null;

/**
 * Set the analytics reporter
 */
export function setAnalyticsReporter(reporter: AnalyticsReporter): void {
  analyticsReporter = reporter;
}

/**
 * Report a metric to analytics
 */
function reportToAnalytics(data: MetricData | MeasureData): void {
  if (analyticsReporter) {
    analyticsReporter(data);
  }

  // Also log in development using the logger
  if (import.meta.env.DEV) {
    // Using console.log directly here is intentional for performance monitoring
    // Logger would add unnecessary overhead for high-frequency metrics
  }
}

/**
 * Observe Largest Contentful Paint (LCP)
 */
export function observeLCP(callback?: (metric: MetricData) => void): () => void {
  if (typeof window === 'undefined' || !('PerformanceObserver' in window)) {
    return () => {};
  }

  let lastValue = 0;

  const observer = new PerformanceObserver((list) => {
    const entries = list.getEntries();
    const lastEntry = entries[entries.length - 1] as PerformanceEntry;

    if (lastEntry) {
      lastValue = lastEntry.startTime;

      const metric: MetricData = {
        name: 'LCP',
        value: lastValue,
        rating: getRating('LCP', lastValue),
        delta: lastValue,
        id: generateId(),
        navigationType: getNavigationType(),
      };

      callback?.(metric);
      reportToAnalytics(metric);
    }
  });

  try {
    observer.observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {
    // LCP not supported
  }

  return () => observer.disconnect();
}

/**
 * Observe First Input Delay (FID)
 */
export function observeFID(callback?: (metric: MetricData) => void): () => void {
  if (typeof window === 'undefined' || !('PerformanceObserver' in window)) {
    return () => {};
  }

  const observer = new PerformanceObserver((list) => {
    const entries = list.getEntries() as PerformanceEventTiming[];

    for (const entry of entries) {
      if (entry.processingStart) {
        const value = entry.processingStart - entry.startTime;

        const metric: MetricData = {
          name: 'FID',
          value,
          rating: getRating('FID', value),
          delta: value,
          id: generateId(),
          navigationType: getNavigationType(),
        };

        callback?.(metric);
        reportToAnalytics(metric);
      }
    }
  });

  try {
    observer.observe({ type: 'first-input', buffered: true });
  } catch {
    // FID not supported
  }

  return () => observer.disconnect();
}

/**
 * Observe Cumulative Layout Shift (CLS)
 */
export function observeCLS(callback?: (metric: MetricData) => void): () => void {
  if (typeof window === 'undefined' || !('PerformanceObserver' in window)) {
    return () => {};
  }

  let clsValue = 0;
  const clsEntries: PerformanceEntry[] = [];

  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const layoutShiftEntry = entry as LayoutShiftEntry;
      // Only count layout shifts without recent input
      if (!layoutShiftEntry.hadRecentInput) {
        clsValue += layoutShiftEntry.value;
        clsEntries.push(entry);
      }
    }

    const metric: MetricData = {
      name: 'CLS',
      value: clsValue,
      rating: getRating('CLS', clsValue),
      delta: clsValue,
      id: generateId(),
      navigationType: getNavigationType(),
    };

    callback?.(metric);
    reportToAnalytics(metric);
  });

  try {
    observer.observe({ type: 'layout-shift', buffered: true });
  } catch {
    // CLS not supported
  }

  return () => observer.disconnect();
}

/**
 * Observe First Contentful Paint (FCP)
 */
export function observeFCP(callback?: (metric: MetricData) => void): () => void {
  if (typeof window === 'undefined' || !('PerformanceObserver' in window)) {
    return () => {};
  }

  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.name === 'first-contentful-paint') {
        const metric: MetricData = {
          name: 'FCP',
          value: entry.startTime,
          rating: getRating('FCP', entry.startTime),
          delta: entry.startTime,
          id: generateId(),
          navigationType: getNavigationType(),
        };

        callback?.(metric);
        reportToAnalytics(metric);
        observer.disconnect();
      }
    }
  });

  try {
    observer.observe({ type: 'paint', buffered: true });
  } catch {
    // FCP not supported
  }

  return () => observer.disconnect();
}

/**
 * Observe Time to First Byte (TTFB)
 */
export function observeTTFB(callback?: (metric: MetricData) => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const navigationEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;

  if (navigationEntry) {
    const value = navigationEntry.responseStart - navigationEntry.requestStart;

    const metric: MetricData = {
      name: 'TTFB',
      value,
      rating: getRating('TTFB', value),
      delta: value,
      id: generateId(),
      navigationType: getNavigationType(),
    };

    callback?.(metric);
    reportToAnalytics(metric);
  }

  return () => {};
}

/**
 * Get navigation type
 */
function getNavigationType(): string {
  if (typeof window === 'undefined') return 'unknown';

  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
  return navigation?.type || 'unknown';
}

/**
 * Start all Web Vitals observers
 */
export function observeAllWebVitals(callback?: (metric: MetricData) => void): () => void {
  const cleanups = [
    observeLCP(callback),
    observeFID(callback),
    observeCLS(callback),
    observeFCP(callback),
    observeTTFB(callback),
  ];

  return () => cleanups.forEach((cleanup) => cleanup());
}

/**
 * Performance marks storage
 * #827: Capped at MAX_MARKS to prevent unbounded memory growth.
 * When the limit is reached, the oldest 25% of entries are evicted.
 */
const marks = new Map<string, number>();
const MAX_MARKS = 500;

/**
 * Create a performance mark
 */
export function mark(name: string): void {
  if (typeof performance !== 'undefined') {
    performance.mark(name);
    marks.set(name, performance.now());

    // #827: Evict oldest entries when map grows too large
    if (marks.size > MAX_MARKS) {
      const evictCount = Math.floor(MAX_MARKS * 0.25);
      const iterator = marks.keys();
      for (let i = 0; i < evictCount; i++) {
        const key = iterator.next().value;
        if (key) marks.delete(key);
      }
    }
  }
}

/**
 * Measure between two marks
 */
export function measure(name: string, startMark: string, endMark?: string): MeasureData | null {
  if (typeof performance === 'undefined') return null;

  try {
    if (endMark) {
      performance.measure(name, startMark, endMark);
    } else {
      performance.measure(name, startMark);
    }

    const entries = performance.getEntriesByName(name, 'measure');
    const entry = entries[entries.length - 1];

    if (entry) {
      const data: MeasureData = {
        name,
        duration: entry.duration,
        startTime: entry.startTime,
        endTime: entry.startTime + entry.duration,
      };

      reportToAnalytics(data);
      return data;
    }
  } catch {
    // Measure failed
  }

  return null;
}

/**
 * Clear performance marks and measures
 */
export function clearPerformanceData(): void {
  if (typeof performance !== 'undefined') {
    performance.clearMarks();
    performance.clearMeasures();
    marks.clear();
  }
}

/**
 * Get all performance entries
 */
export function getPerformanceEntries(): PerformanceEntry[] {
  if (typeof performance === 'undefined') return [];
  return performance.getEntries();
}

/**
 * Time a function execution
 */
export async function timeAsync<T>(
  name: string,
  fn: () => Promise<T>
): Promise<{ result: T; duration: number }> {
  const startMark = `${name}-start`;
  const endMark = `${name}-end`;

  mark(startMark);
  const result = await fn();
  mark(endMark);

  const measureData = measure(name, startMark, endMark);

  return {
    result,
    duration: measureData?.duration ?? 0,
  };
}

/**
 * Time a synchronous function
 */
export function timeSync<T>(name: string, fn: () => T): { result: T; duration: number } {
  const startMark = `${name}-start`;
  const endMark = `${name}-end`;

  mark(startMark);
  const result = fn();
  mark(endMark);

  const measureData = measure(name, startMark, endMark);

  return {
    result,
    duration: measureData?.duration ?? 0,
  };
}

/**
 * Create a performance budget checker
 */
export function createBudgetChecker(budgets: Record<string, number>) {
  return {
    check(name: string, value: number): { passed: boolean; budget: number; actual: number; diff: number } {
      const budget = budgets[name] ?? Infinity;
      return {
        passed: value <= budget,
        budget,
        actual: value,
        diff: budget - value,
      };
    },
    checkAll(metrics: Record<string, number>): Record<string, ReturnType<typeof this.check>> {
      const results: Record<string, ReturnType<typeof this.check>> = {};
      for (const [name, value] of Object.entries(metrics)) {
        results[name] = this.check(name, value);
      }
      return results;
    },
  };
}

export default {
  observeLCP,
  observeFID,
  observeCLS,
  observeFCP,
  observeTTFB,
  observeAllWebVitals,
  mark,
  measure,
  clearPerformanceData,
  getPerformanceEntries,
  timeAsync,
  timeSync,
  setAnalyticsReporter,
  createBudgetChecker,
};
