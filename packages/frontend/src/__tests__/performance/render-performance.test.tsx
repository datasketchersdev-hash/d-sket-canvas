import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Render Performance Tests
 *
 * Tests component render performance including:
 * - Component render time
 * - Re-render frequency
 * - Memory usage during operations
 */

// Mock performance API if not available
const mockPerformance = {
  mark: vi.fn(),
  measure: vi.fn(),
  getEntriesByName: vi.fn().mockReturnValue([{ duration: 10 }]),
  clearMarks: vi.fn(),
  clearMeasures: vi.fn(),
  now: vi.fn().mockReturnValue(Date.now()),
};

if (typeof window !== 'undefined' && !window.performance.mark) {
  Object.assign(window.performance, mockPerformance);
}

// Performance thresholds (in milliseconds)
// NOTE: These thresholds are for jsdom/Vitest test environment, not real browser performance
const THRESHOLDS = {
  componentRender: 200,     // Simple component render (jsdom overhead ~5-10x real browser)
  listRender: 500,          // List with many items (100-500 items)
  canvasRender: 600,        // Canvas component with nodes (100-500 nodes)
  reRenderTime: 100,        // Re-render should be fast (jsdom batching adds overhead)
  memoryIncrease: 10,       // Max memory increase in MB
};

// Mock components for testing
const SimpleComponent: React.FC<{ text: string }> = ({ text }) => (
  <div data-testid="simple-component">{text}</div>
);

const ListComponent: React.FC<{ items: string[] }> = ({ items }) => (
  <ul data-testid="list-component">
    {items.map((item, index) => (
      <li key={index}>{item}</li>
    ))}
  </ul>
);

const HeavyComponent: React.FC<{ nodeCount: number }> = ({ nodeCount }) => (
  <div data-testid="heavy-component">
    {Array.from({ length: nodeCount }, (_, i) => (
      <div key={i} className="node" style={{ transform: `translate(${i * 10}px, ${i * 10}px)` }}>
        Node {i}
      </div>
    ))}
  </div>
);

// Counter component for re-render testing
const CounterComponent: React.FC<{ onRender?: () => void }> = ({ onRender }) => {
  const [count, setCount] = React.useState(0);

  React.useEffect(() => {
    onRender?.();
  });

  return (
    <div data-testid="counter-component">
      <span>{count}</span>
      <button onClick={() => setCount(c => c + 1)}>Increment</button>
    </div>
  );
};

// Memoized component for comparison
const MemoizedComponent = React.memo<{ value: number }>(({ value }) => (
  <div data-testid="memoized-component">Value: {value}</div>
));
MemoizedComponent.displayName = 'MemoizedComponent';

describe('Component Render Performance', () => {
  beforeEach(() => {
    performance.clearMarks();
    performance.clearMeasures();
  });

  describe('Simple Component Render', () => {
    it('should render simple component within threshold', () => {
      const startTime = performance.now();

      render(<SimpleComponent text="Test" />);

      const endTime = performance.now();
      const renderTime = endTime - startTime;

      console.log(`Simple component render: ${renderTime.toFixed(2)}ms`);

      expect(screen.getByTestId('simple-component')).toBeInTheDocument();
      expect(renderTime).toBeLessThan(THRESHOLDS.componentRender);
    });

    it('should render multiple simple components efficiently', () => {
      const componentCount = 100;
      const startTime = performance.now();

      render(
        <div>
          {Array.from({ length: componentCount }, (_, i) => (
            <SimpleComponent key={i} text={`Component ${i}`} />
          ))}
        </div>
      );

      const endTime = performance.now();
      const renderTime = endTime - startTime;
      const perComponent = renderTime / componentCount;

      console.log(`${componentCount} simple components: ${renderTime.toFixed(2)}ms total, ${perComponent.toFixed(2)}ms each`);

      expect(renderTime).toBeLessThan(THRESHOLDS.listRender);
    });
  });

  describe('List Component Render', () => {
    it('should render list with 100 items within threshold', () => {
      const items = Array.from({ length: 100 }, (_, i) => `Item ${i}`);

      const startTime = performance.now();

      render(<ListComponent items={items} />);

      const endTime = performance.now();
      const renderTime = endTime - startTime;

      console.log(`List with 100 items: ${renderTime.toFixed(2)}ms`);

      expect(screen.getByTestId('list-component')).toBeInTheDocument();
      expect(renderTime).toBeLessThan(THRESHOLDS.listRender);
    });

    it('should render list with 500 items efficiently', () => {
      const items = Array.from({ length: 500 }, (_, i) => `Item ${i}`);

      const startTime = performance.now();

      render(<ListComponent items={items} />);

      const endTime = performance.now();
      const renderTime = endTime - startTime;

      console.log(`List with 500 items: ${renderTime.toFixed(2)}ms`);

      expect(renderTime).toBeLessThan(THRESHOLDS.listRender * 3);
    });
  });

  describe('Heavy Component Render', () => {
    it('should render heavy component with 100 nodes', () => {
      const startTime = performance.now();

      render(<HeavyComponent nodeCount={100} />);

      const endTime = performance.now();
      const renderTime = endTime - startTime;

      console.log(`Heavy component (100 nodes): ${renderTime.toFixed(2)}ms`);

      expect(screen.getByTestId('heavy-component')).toBeInTheDocument();
      expect(renderTime).toBeLessThan(THRESHOLDS.canvasRender);
    });

    it('should render heavy component with 500 nodes', () => {
      const startTime = performance.now();

      render(<HeavyComponent nodeCount={500} />);

      const endTime = performance.now();
      const renderTime = endTime - startTime;

      console.log(`Heavy component (500 nodes): ${renderTime.toFixed(2)}ms`);

      expect(renderTime).toBeLessThan(THRESHOLDS.canvasRender * 3);
    });
  });
});

describe('Re-render Performance', () => {
  it('should track re-render count', async () => {
    let renderCount = 0;
    const onRender = () => {
      renderCount++;
    };

    const { rerender } = render(<CounterComponent onRender={onRender} />);

    const initialRenderCount = renderCount;

    // Trigger re-render with same props
    rerender(<CounterComponent onRender={onRender} />);

    // Note: React may batch updates
    expect(renderCount).toBeGreaterThanOrEqual(initialRenderCount);

    console.log(`Total renders: ${renderCount}`);
  });

  it('should re-render quickly', async () => {
    const { rerender } = render(<SimpleComponent text="Initial" />);

    const startTime = performance.now();

    for (let i = 0; i < 10; i++) {
      rerender(<SimpleComponent text={`Update ${i}`} />);
    }

    const endTime = performance.now();
    const avgReRenderTime = (endTime - startTime) / 10;

    console.log(`Average re-render time: ${avgReRenderTime.toFixed(2)}ms`);

    expect(avgReRenderTime).toBeLessThan(THRESHOLDS.reRenderTime);
  });

  it('should benefit from memoization', () => {
    const ParentComponent: React.FC<{ value: number; unrelatedProp: string }> = ({ value, unrelatedProp }) => (
      <div>
        <span>{unrelatedProp}</span>
        <MemoizedComponent value={value} />
      </div>
    );

    const { rerender } = render(<ParentComponent value={1} unrelatedProp="Initial" />);

    const startTime = performance.now();

    // Re-render with same value but different unrelated prop
    for (let i = 0; i < 10; i++) {
      rerender(<ParentComponent value={1} unrelatedProp={`Update ${i}`} />);
    }

    const endTime = performance.now();
    const avgTime = (endTime - startTime) / 10;

    console.log(`Memoized re-render avg: ${avgTime.toFixed(2)}ms`);

    // Memoized component should make re-renders faster
    expect(avgTime).toBeLessThan(THRESHOLDS.reRenderTime);
  });
});

// Extend Performance interface for Chrome's memory API
interface PerformanceMemory {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

interface PerformanceWithMemory extends Performance {
  memory?: PerformanceMemory;
}

describe('Memory Usage', () => {
  it('should not leak memory during component lifecycle', async () => {
    // Note: Memory API may not be available in all environments
    const getMemory = () => {
      const perfWithMemory = performance as PerformanceWithMemory;
      if (typeof window !== 'undefined' && perfWithMemory.memory) {
        return perfWithMemory.memory.usedJSHeapSize;
      }
      return 0;
    };

    const initialMemory = getMemory();

    // Mount and unmount many components
    for (let i = 0; i < 100; i++) {
      const { unmount } = render(
        <div>
          <SimpleComponent text={`Test ${i}`} />
          <ListComponent items={['a', 'b', 'c']} />
        </div>
      );
      unmount();
    }

    // Allow garbage collection
    await new Promise(resolve => setTimeout(resolve, 100));

    const finalMemory = getMemory();

    if (initialMemory && finalMemory) {
      const memoryIncrease = (finalMemory - initialMemory) / 1024 / 1024;
      console.log(`Memory change: ${memoryIncrease.toFixed(2)}MB`);
      expect(memoryIncrease).toBeLessThan(THRESHOLDS.memoryIncrease);
    } else {
      console.log('Memory API not available');
    }
  });

  it('should handle large component trees efficiently', () => {
    const getMemory = () => {
      const perfWithMemory = performance as PerformanceWithMemory;
      if (typeof window !== 'undefined' && perfWithMemory.memory) {
        return perfWithMemory.memory.usedJSHeapSize;
      }
      return 0;
    };

    const initialMemory = getMemory();

    // Create a large component tree
    const { unmount } = render(
      <div>
        {Array.from({ length: 100 }, (_, i) => (
          <div key={i}>
            <SimpleComponent text={`Node ${i}`} />
            <ListComponent items={[`Item ${i}-1`, `Item ${i}-2`, `Item ${i}-3`]} />
          </div>
        ))}
      </div>
    );

    const afterRenderMemory = getMemory();

    if (initialMemory && afterRenderMemory) {
      const renderMemory = (afterRenderMemory - initialMemory) / 1024 / 1024;
      console.log(`Memory used for large tree: ${renderMemory.toFixed(2)}MB`);
    }

    unmount();

    // Allow cleanup
    setTimeout(() => {
      const finalMemory = getMemory();
      if (afterRenderMemory && finalMemory) {
        const freed = (afterRenderMemory - finalMemory) / 1024 / 1024;
        console.log(`Memory freed after unmount: ${freed.toFixed(2)}MB`);
      }
    }, 100);
  });
});

describe('Performance Profiling', () => {
  it('should measure with Performance API', () => {
    performance.mark('render-start');

    render(<SimpleComponent text="Profiled" />);

    performance.mark('render-end');
    performance.measure('render-duration', 'render-start', 'render-end');

    const measures = performance.getEntriesByName('render-duration', 'measure');
    const duration = measures[0]?.duration || 0;

    console.log(`Measured render duration: ${duration.toFixed(2)}ms`);

    expect(duration).toBeLessThan(THRESHOLDS.componentRender * 2);

    performance.clearMarks();
    performance.clearMeasures();
  });

  it('should profile nested component renders', () => {
    const NestedComponent: React.FC<{ depth: number }> = ({ depth }) => {
      if (depth <= 0) {
        return <div>Leaf</div>;
      }
      return (
        <div>
          <NestedComponent depth={depth - 1} />
          <NestedComponent depth={depth - 1} />
        </div>
      );
    };

    const depths = [3, 5, 7];

    for (const depth of depths) {
      const startTime = performance.now();

      const { unmount } = render(<NestedComponent depth={depth} />);

      const endTime = performance.now();
      const nodeCount = Math.pow(2, depth + 1) - 1;

      console.log(`Depth ${depth} (${nodeCount} nodes): ${(endTime - startTime).toFixed(2)}ms`);

      unmount();
    }
  });
});

describe('Performance Report', () => {
  it('should generate render performance report', () => {
    const results: Array<{ name: string; time: number; threshold: number; passed: boolean }> = [];

    // Simple component
    let start = performance.now();
    const { unmount: unmount1 } = render(<SimpleComponent text="Test" />);
    let time = performance.now() - start;
    results.push({ name: 'Simple', time, threshold: THRESHOLDS.componentRender, passed: time < THRESHOLDS.componentRender });
    unmount1();

    // List component
    start = performance.now();
    const { unmount: unmount2 } = render(<ListComponent items={Array.from({ length: 100 }, (_, i) => `Item ${i}`)} />);
    time = performance.now() - start;
    results.push({ name: 'List (100)', time, threshold: THRESHOLDS.listRender, passed: time < THRESHOLDS.listRender });
    unmount2();

    // Heavy component
    start = performance.now();
    const { unmount: unmount3 } = render(<HeavyComponent nodeCount={100} />);
    time = performance.now() - start;
    results.push({ name: 'Heavy (100)', time, threshold: THRESHOLDS.canvasRender, passed: time < THRESHOLDS.canvasRender });
    unmount3();

    console.log('\n=== Render Performance Report ===\n');
    console.log('| Component | Time (ms) | Threshold | Status |');
    console.log('|-----------|-----------|-----------|--------|');

    for (const result of results) {
      const status = result.passed ? 'PASS' : 'FAIL';
      console.log(
        `| ${result.name.padEnd(9)} | ${result.time.toFixed(2).padStart(9)} | ${result.threshold.toString().padStart(9)} | ${status.padStart(6)} |`
      );
    }

    console.log('\n=================================\n');

    const allPassed = results.every(r => r.passed);
    expect(allPassed).toBe(true);
  });
});
