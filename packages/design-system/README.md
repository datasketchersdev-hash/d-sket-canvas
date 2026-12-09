# @d-sket/design-system

D-SKET Canvas 디자인 시스템 — 토큰, 프리미티브 컴포넌트, 글로벌 스타일.

## 구조

```
src/
├── index.ts              public API (이걸 통해서만 import)
├── tailwind-preset.ts    Tailwind preset (PALETTE + paletteVarsPlugin)
├── styles/
│   ├── globals.css       CSS 변수 + 기본 스타일
│   ├── glass.css         Glassmorphism 유틸
│   ├── animations.css
│   └── ...
├── components/
│   ├── Button.tsx
│   ├── Input.tsx
│   ├── Dialog.tsx
│   ├── ... (18개 프리미티브)
│   └── index.ts
└── utils/
    └── cn.ts
```

## 사용

### Frontend (앱 패키지)에서

```ts
// 1) Tailwind preset 상속
// packages/frontend/tailwind.config.ts
import preset from '@d-sket/design-system/tailwind-preset';
export default { presets: [preset], content: [...] };

// 2) 글로벌 스타일 (앱 진입점에서 1회)
// packages/frontend/src/main.tsx
import '@d-sket/design-system/styles/globals.css';

// 3) 컴포넌트
import { Button, Dialog } from '@d-sket/design-system';
```

### 도메인 컴포넌트 (Frontend) vs 디자인 컴포넌트 (이 패키지)

- **이 패키지**: 비즈니스 로직 없는 순수 UI (Button, Input, Dialog, Toast, ...)
- **Frontend**: 도메인/기능 컴포넌트 (CanvasNode, CommentPanel, MeetingDialog, ...)

도메인 컴포넌트는 프리미티브를 조합해 만든다. **역방향 의존 금지** (design-system이 frontend를 import하지 않음).

## 토큰 변경 시

CSS 변수만 바꾸면 모든 컴포넌트에 즉시 반영. Tailwind 색상 팔레트는 `tailwind-preset.ts`의 `PALETTE` 상수가 단일 소스.

## Storybook

```bash
pnpm --filter @d-sket/design-system storybook        # localhost:6006
pnpm --filter @d-sket/design-system build-storybook  # 정적 빌드
```

**클린 격리**: 디자인 시스템 Storybook은 frontend의 i18n / QueryClient / Router 같은 도메인
provider 없이 동작 — 순수 UI 프리미티브만 시연 (3개 stories: Button / Input / Dialog).
도메인 컴포넌트의 stories는 `packages/frontend/.storybook/`에 별도 운영.

`.storybook/main.ts`, `.storybook/preview.tsx`만 수정하면 design-system Storybook 단독 갱신 가능.

## 개발

이 패키지는 빌드 산출물이 없다 (TS 소스 직접 import). Vite/tsc가 모노레포 workspace 경로를 직접 해석.
