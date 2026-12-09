import type { TestRunnerConfig } from '@storybook/test-runner';
import { injectAxe, checkA11y } from 'axe-playwright';
import { getStoryContext } from '@storybook/test-runner';

/**
 * Storybook Test Runner Configuration
 *
 * This configuration enables:
 * - Accessibility testing for all stories
 * - Snapshot testing for visual regression
 * - Interaction testing from play functions
 */

const config: TestRunnerConfig = {
  /**
   * Hook that runs before each test
   * Used to inject axe-core for accessibility testing
   */
  async preVisit(page) {
    // Inject axe-core accessibility testing library
    await injectAxe(page);
  },

  /**
   * Hook that runs after each story is rendered
   * Used to run accessibility checks
   */
  async postVisit(page, context) {
    // Get story context for configuration
    const storyContext = await getStoryContext(page, context);

    // Skip accessibility tests for stories that opt out
    const skipA11y = storyContext.parameters?.a11y?.disable;
    if (!skipA11y) {
      await checkA11y(page, '#storybook-root', {
        detailedReport: true,
        detailedReportOptions: {
          html: true,
        },
        axeOptions: {
          rules: {
            // Disable color contrast for stories using CSS variables
            'color-contrast': { enabled: false },
          },
        },
      });
    }

    // Take screenshot for visual regression testing
    const takeSnapshot = storyContext.parameters?.snapshot?.disable !== true;
    if (takeSnapshot) {
      const element = await page.$('#storybook-root');
      if (element) {
        const screenshot = await element.screenshot();
        expect(screenshot).toMatchImageSnapshot({
          customSnapshotIdentifier: `${context.id}-snapshot`,
          failureThreshold: 0.01,
          failureThresholdType: 'percent',
        });
      }
    }
  },

  /**
   * Test timeout in milliseconds
   */
  testTimeout: 15000,

  /**
   * Tags to filter stories for testing
   */
  tags: {
    // Stories tagged with 'skip-test' will not run
    skip: ['skip-test'],
    // Stories tagged with 'a11y-only' will only run accessibility tests
    include: [],
    exclude: [],
  },

  /**
   * Browser launch options
   */
  launchOptions: {
    headless: true,
  },
};

export default config;

/**
 * Custom matcher for image snapshot testing
 * This extends Jest's expect with image comparison
 */
declare global {
  namespace jest {
    interface Matchers<R> {
      toMatchImageSnapshot(options?: {
        customSnapshotIdentifier?: string;
        failureThreshold?: number;
        failureThresholdType?: 'percent' | 'pixel';
      }): R;
    }
  }
}

/**
 * Setup function for visual regression testing
 * Called once before all tests
 */
export async function setup() {
  // Configure image snapshot matching
  const { configureToMatchImageSnapshot } = await import('jest-image-snapshot');
  const toMatchImageSnapshot = configureToMatchImageSnapshot({
    customDiffConfig: {
      threshold: 0.1,
    },
    noColors: true,
  });

  expect.extend({ toMatchImageSnapshot });
}

/**
 * Teardown function after all tests
 */
export async function teardown() {
  // Cleanup if needed
}
