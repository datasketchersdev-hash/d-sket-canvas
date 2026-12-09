# `hooks/mvvm/` — ViewModel 훅

이 디렉토리의 훅은 **ViewModel** 역할을 한다. 컴포넌트(View)가 Zustand 스토어/API/도메인 로직을 직접 다루지 않도록 흡수해서 명시적 인터페이스를 제공한다.

## 컨벤션

```ts
// hooks/mvvm/useFooNode.ts
export function useFooNode(id: string, data: FooNodeData) {
  const { updateNode } = useCanvasActions();          // 스토어는 VM 안에서만
  const [isEditing, setIsEditing] = useState(false);
  // ... derived state, handlers, effects
  return { isEditing, setIsEditing, label, handleBlur, ... };
}
```

```tsx
// components/canvas/nodes/FooNode.tsx
const vm = useFooNode(id, data);                       // 스토어 import 0건
return <div onClick={vm.handleClick}>{vm.label}</div>;
```

## 추가 규칙

- 컴포넌트(View)는 ViewModel 훅 외 도메인 의존성 import 최소화
- ViewModel 훅 사이의 의존성은 명시적 (한 VM이 다른 VM을 호출 가능, 단방향 유지)
- 디자인 토큰/컴포넌트는 `@d-sket/design-system`만 사용

## 분류

- `useXxxNode.ts` / `useXxxEdge.ts` — canvas 노드/엣지 ViewModel
- `useXxxVM.ts` — 일반 도메인 ViewModel (Meeting, AI, History, Auth, Toast 등)

## 단일 atomic store wrapper (Plan-10 Phase 1, 2026-05-10)

컴포넌트가 Zustand store를 직접 import(`@/store/xxxStore`)하는 사례를 정리하기 위해
**MVVM wrapper**를 도입한다. 단일 atomic state read도 wrapper를 거쳐 일관된 표면을 제공한다.

| Wrapper | 대상 store | 도입 |
|---------|-----------|------|
| `useAuthVM` | `authStore` | Phase 1 |
| `useToastVM` | `toastStore` (+ imperative `toast` re-export) | Phase 1 |

`toastStore`처럼 비훅 컨텍스트(서비스/이벤트 핸들러)에서 호출 필요하면 wrapper에서
imperative API를 같이 re-export한다 (예: `import { toast } from '@/hooks/mvvm/useToastVM'`).

후속 진행: GitLab EPIC #1308
- collaborationStore / exportStore / chatStore / permissionStore / canvasStore / meetingStore wrapper 추가
- 잔여 ~70개 컴포넌트 점진 변환
- ESLint `no-restricted-imports` 룰로 신규 직접 import 차단
