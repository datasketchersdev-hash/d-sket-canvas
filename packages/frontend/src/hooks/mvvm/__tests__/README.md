# MVVM 훅 테스트 — 패턴 가이드

## 현황 (2026-05-10)

| 카테고리 | 개수 | 상태 |
|---------|-----|------|
| **이번 PR 추가** (reference) | 5개 | ✅ |
| - useAIChatFABVM | | ✅ |
| - useUndoRedoVM | | ✅ |
| - useCollaborationPresenceVM | | ✅ |
| - useAIKeysSectionVM | | ✅ |
| - useEditorWSToast | | ✅ |
| **잔여 (GitLab 이슈로 추적)** | ~33개 | 별도 sprint |

총 21 단위 테스트 케이스 (5 파일) — 모든 패턴(단일 store / 다중 store / 액션 디스패치 / 사이드이펙트 훅 / props 옵션 처리) 커버.

## 표준 패턴 4종

### 1) 단순 store 위임
**예: useAIChatFABVM**

```ts
const mockToggleChat = vi.fn();
vi.mock('@/store/chatStore', () => ({
  useChatStore: () => ({ isOpen: false, toggleChat: mockToggleChat }),
}));

it('toggleChat invokes the chatStore action', () => {
  const { result } = renderHook(() => useAIChatFABVM());
  act(() => result.current.toggleChat());
  expect(mockToggleChat).toHaveBeenCalledTimes(1);
});
```

### 2) selector 형태 store
**예: useCanvasStore((s) => s.selectedNodeIds)**

```ts
const canvasState = { selectedNodeIds: ['n1', 'n2'] };
vi.mock('@/store/canvasStore', () => ({
  useCanvasStore: (selector: (s: typeof canvasState) => unknown) => selector(canvasState),
}));
```

### 3) 다중 store + 파생 상태
**예: useCollaborationPresenceVM (collaborationStore + authStore)**

각 store를 별도 `vi.mock`. VM이 두 store를 조합한 결과(예: `otherParticipants`)가 올바른지 검증.

### 4) 사이드이펙트 훅 (toast 등) — vi.hoisted 사용
**예: useEditorWSToast** — useEffect로 toast 호출

```ts
const mocks = vi.hoisted(() => ({
  isWsConnected: true,
  warning: vi.fn(),
  success: vi.fn(),
}));
vi.mock('@/store/toastStore', () => ({
  toast: { warning: mocks.warning, success: mocks.success },
}));

// rerender로 store 값 변경 → useEffect 재실행 검증
```

## 새 VM 테스트 추가 절차

1. `__tests__/use{Name}.test.ts` 생성 (1:1 매핑)
2. 위 4종 패턴 중 적합한 것 차용
3. 검증 항목 최소 3가지:
   - **상태 노출**: store 값 → VM 인터페이스 매핑
   - **핸들러 동작**: 사용자 액션 → store 액션 디스패치
   - **파생/필터**: 변환 로직(예: `otherParticipants`, `recentUndoItems`)
4. `pnpm --filter @d-sket/canvas-frontend exec vitest run src/hooks/mvvm/__tests__/{이름}.test.ts` 통과 확인

## 잔여 33개 진행 권장

- **canvas 노드 VM 18개** (use*Node, use*Edge): 거의 동일한 단순 store 패턴 → 템플릿 반복으로 빠르게
- **도메인 VM ~12개**: Meeting/AI/Sharing/Settings — 복잡도 중간, 1개당 30~60분
- **개수 만큼 테스트 수**: 33개 × 평균 4 testcase = ~130 testcase 추가

GitLab 이슈로 분할 트래킹 권장 (모듈별 PR — Plan-5b/5c/5d).
