import type { Config } from 'tailwindcss';
import dsPreset from '@d-sket/design-system/tailwind-preset';

/**
 * Frontend Tailwind 설정.
 * 토큰/팔레트/플러그인은 모두 @d-sket/design-system 의 preset이 담당.
 * 이 파일에서는 콘텐츠 스캔 경로만 정의.
 */
const config: Config = {
  presets: [dsPreset as Config],
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
    // 디자인 시스템 컴포넌트도 스캔 (Tailwind 클래스가 그쪽에 있으므로)
    '../design-system/src/**/*.{ts,tsx}',
    // Radix-UI 외부 컴포넌트
    '../../node_modules/@radix-ui/**/*.{js,mjs}',
  ],
};

export default config;
