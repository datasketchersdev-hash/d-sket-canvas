import type { Preview, Decorator } from '@storybook/react';
import * as React from 'react';

import '../src/styles/globals.css';

/**
 * Design System Storybook preview.
 * 프레임워크/라우터/QueryClient 없음 — 순수 UI 프리미티브 시연만.
 * 도메인 의존성 mock이 필요한 stories는 frontend 쪽 storybook에 둔다.
 */

// 테마 토글 데코레이터 (light/dark)
const ThemeDecorator: Decorator = (Story, context) => {
  const theme = context.globals.theme as 'light' | 'dark';

  React.useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [theme]);

  return <Story />;
};

// 일관된 배경/폰트 컨테이너
const ContainerDecorator: Decorator = (Story) => (
  <div
    className="min-h-screen bg-[var(--color-background)] p-4"
    style={{ fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif' }}
  >
    <Story />
  </div>
);

const preview: Preview = {
  decorators: [ThemeDecorator, ContainerDecorator],
  parameters: {
    actions: { argTypesRegex: '^on[A-Z].*' },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    backgrounds: { disable: true }, // 테마 토글로 대체
    layout: 'padded',
    viewport: {
      viewports: {
        mobile: { name: 'Mobile', styles: { width: '375px', height: '667px' } },
        tablet: { name: 'Tablet', styles: { width: '768px', height: '1024px' } },
        desktop: { name: 'Desktop', styles: { width: '1280px', height: '800px' } },
      },
    },
  },
  globalTypes: {
    theme: {
      name: 'Theme',
      description: 'Global theme for components',
      defaultValue: 'light',
      toolbar: {
        icon: 'paintbrush',
        items: [
          { value: 'light', title: 'Light', icon: 'sun' },
          { value: 'dark', title: 'Dark', icon: 'moon' },
        ],
        dynamicTitle: true,
      },
    },
  },
};

export default preview;
