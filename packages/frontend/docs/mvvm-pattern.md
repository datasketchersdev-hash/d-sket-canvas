# MVVM 패턴 가이드 (Frontend)

> 문서 ID: `#1171` · 적용 범위: `packages/frontend/src/**` · 최종 업데이트: 2026-04-26
> 사례 PR: `#1155-1` ~ `#1155-5`

D-SKET Canvas FE 는 React + Zustand + Vite 스택 위에 **MVVM(Model–View–ViewModel)**
패턴으로 컴포넌트를 분리한다. 이 문서는 신규 화면을 추가하거나 기존 화면을
리팩토링할 때 따라야 할 책임 분리/네이밍/테스트 규칙을 정리한다.

---

## 1. 왜 MVVM 인가

기존 컴포넌트는 한 파일에 다음을 모두 안고 있었다.

- form 입력 state
- store 구독 + 부수효과 (zustand selector, useEffect)
- 외부 API 호출 (`aiApi`, `historyStore.fetchHistory` 등)
- 분기 로직 (1-pass / 2-pass, 모드 자동감지, 폴백)
- 파생 계산 (filter, group, dateGroup)
- DnD/Touch 등 브라우저 이벤트 핸들러
- JSX

결과는 항상 같았다 — **단위 테스트가 어렵고, 디자이너 리뷰 시 JSX 가 묻히고,
중복된 상태 동기화 버그가 잦다.**

MVVM 분리를 통해

1. ViewModel(훅) 단위 테스트로 **로직 회귀를 막는다** (vitest + @testing-library/react `renderHook`).
2. View 가 “props 만 받는 dumb component” 에 가까워져 **디자인/i18n 변경에 강하다**.
3. Model(zustand store) 은 단일 진실원으로 남고 ViewModel 만이 그것을 소비한다.

---

## 2. 책임 분리

```
┌────────────────────────────────────────────────────────────────┐
│                          View                                   │
│  packages/frontend/src/components/**/*.tsx                      │
│                                                                 │
│  - JSX 렌더링 + Tailwind 클래스                                  │
│  - i18n (`useTranslation`)                                     │
│  - DOM 측정 (ResizeObserver, autoResize) — 불가피한 경우만        │
│  - 자식 컴포넌트 합성                                             │
│                                                                 │
│  금지: API 호출, store 직접 mutate, 비즈니스 분기                  │
└─────────────────────────▲──────────────────────────────────────┘
                          │ vm (state + callbacks)
┌─────────────────────────┴──────────────────────────────────────┐
│                       ViewModel                                 │
│  packages/frontend/src/hooks/use<Feature>.ts                    │
│                                                                 │
│  - useState / useReducer / useMemo / useCallback                │
│  - store selector 호출 (useAIStore, useCanvasNodes …)           │
│  - 외부 API 호출 (aiApi, lib/api/*)                              │
│  - 파생 상태 (canGenerate, flatItems, acceptedRelations …)        │
│  - 분기 로직 (1-pass/2-pass, 모드 자동감지/수동선택)                │
│  - 이벤트 핸들러 정의 (handleGenerate, handleAccept …)             │
│                                                                 │
│  금지: JSX 반환, DOM 직접 조작 (ref 통해 측정만 허용)               │
└─────────────────────────▲──────────────────────────────────────┘
                          │ getState / setState
┌─────────────────────────┴──────────────────────────────────────┐
│                          Model                                  │
│  packages/frontend/src/store/<feature>Store.ts (zustand)        │
│                                                                 │
│  - 영속 상태 (canvas, history, ai generation, auth …)             │
│  - 서버 상태와의 동기화 (startGeneration → SSE → store update)     │
│  - selector 훅 export (useIsGenerating, useCombinedHistory …)    │
│                                                                 │
│  금지: View 또는 ViewModel 의 책임을 직접 수행                      │
└────────────────────────────────────────────────────────────────┘
```

### 파일 위치 규약

| 레이어 | 위치 | 예시 |
|--------|------|------|
| View | `src/components/<domain>/<Name>.tsx` | `components/ai/AIGenerateInline.tsx` |
| ViewModel | `src/hooks/use<Name>.ts` | `hooks/useAIGenerateInline.ts` |
| ViewModel 테스트 | `src/hooks/__tests__/use<Name>.test.ts` | `hooks/__tests__/useAIGenerateInline.test.ts` |
| Model | `src/store/<name>Store.ts` 또는 `src/store/<domain>/` | `store/aiStore.ts` |

> ViewModel 은 컴포넌트 1:1 로 둔다. 여러 화면이 공유하는 셀렉터/순수함수는
> `lib/` 또는 store 로 옮긴다.

---

## 3. ViewModel 작성 규칙

### 3.1 시그니처

```ts
export interface UseFeatureOptions {
  // 부모가 주입하는 컨텍스트 (canvasId, isOpen, callbacks 등)
}

export interface UseFeatureResult {
  // ── State ────────────────────────────────
  // ── Derived ──────────────────────────────
  // ── Actions ──────────────────────────────
}

export function useFeature(options: UseFeatureOptions): UseFeatureResult { ... }
```

`Options` / `Result` 인터페이스는 반드시 export 한다 — View 가 prop drilling
없이도 타입을 유추할 수 있고, 테스트에서 `Partial<UseFeatureResult>` 로
mock 하기 쉬워진다.

### 3.2 반환 객체 섹션화

`useAIGenerateInline.ts:264-305` 처럼 주석으로 섹션을 나눈다.

```
// ── Form state ────────────────────────────
// ── Store state (read-only) ───────────────
// ── Derived ───────────────────────────────
// ── Actions ───────────────────────────────
```

### 3.3 순수 함수 분리

ViewModel 내부에서 분기/계산이 복잡해지면 **모듈 레벨 순수 함수로 export** 한다.
독립 단위 테스트가 가능해진다.

`useNodePalette.ts:72` 의 `detectDiagramMode(nodes)` 가 모범 예시 — 7개의
입력별 단위 테스트로 모드 감지 로직을 잠근다.

### 3.4 모듈 레벨 상수

매 렌더마다 재할당되면 안 되는 정적 데이터(`MODES`, `nodeConfigByType`)는
훅 바깥의 `const` 로 둔다. (`useNodePalette.ts:45-63` 참고)

### 3.5 store 의존성 처리

- store 는 selector 훅(`useIsGenerating`)으로 구독 — 객체 destructuring 으로
  store 전체를 가져오면 불필요한 re-render 가 발생한다.
- 액션은 `useStore.getState()` 가 아닌 `useStore()` 로 가져와 dispatch.
- ViewModel 이 store 를 mutate 하는 유일한 경로가 되도록, View 는 store hook 을
  직접 호출하지 않는다 (불가피한 경우 — i18n 등 — 만 예외).

### 3.6 외부 API 호출 위치

`aiApi.recommendDiagramType(prompt)` 처럼 **fetch 호출은 ViewModel 안에서**
한다. View 에는 절대 두지 않는다. (#1155-1 의 `handleGenerate` 가 본보기)

---

## 4. View 작성 규칙

### 4.1 호출 형태

```tsx
export const AIGenerateInline = memo(function AIGenerateInline(props: AIGenerateInlineProps) {
  const vm = useAIGenerateInline({ canvasId: props.canvasId, language: props.language });

  return (
    <div>
      <Button disabled={!vm.canGenerate} onClick={vm.handleGenerate}>
        {vm.generateButtonLabel}
      </Button>
    </div>
  );
});
```

- View 첫 줄은 `const vm = useFeature(...)` 로 통일.
- `vm.` 접두사를 통해 “이 값은 ViewModel 에서 왔다” 가 시각적으로 드러난다.
- `memo` 는 부모 re-render 가 빈번한 패널/팔레트류에 권장.

### 4.2 허용/금지

| 허용 | 금지 |
|------|------|
| `useTranslation`, `useNavigate`, `useTheme` 등 React Router/i18n 훅 | `aiApi.foo()` 직접 호출 |
| `useRef` + `ResizeObserver` 같은 DOM 측정 | `useState` 로 form 상태 보관 |
| 자식 컴포넌트 합성, 조건부 렌더 | `if (loading) await fetch(...)` 같은 부수효과 |
| `cn(...)` Tailwind 합성 | store action dispatch — vm 통해 호출 |

### 4.3 size guideline

리팩토링 후 View 는 보통 **150~300 줄** 사이로 수렴한다. 그 이상이면
하위 컴포넌트로 더 쪼개거나, ViewModel 로 추출 못한 분기가 있는지 의심한다.

#1155-4 `HistoryBrowser.tsx` — **510 → 절반 수준**으로 감소.

---

## 5. Model(Store) 규칙

- 새 도메인 store 는 `src/store/<feature>Store.ts` 1 개로 시작 — 커지면
  `src/store/<feature>/` 아래 split.
- selector 훅을 같이 export → ViewModel 에서 직접 참조.
- 서버 상태(SSE, WebSocket)와의 동기화는 store 내부에서 해결한다 — ViewModel 이
  WebSocket 라이프사이클을 들고 있지 않게 한다.
- `aiStore.ts` 의 `startGeneration` 처럼 “긴 부수효과 액션” 은 Promise 를
  반환해 ViewModel 에서 await 가능하게 만든다.

---

## 6. TDD Phase 1~4 (#1155 시리즈에서 검증된 절차)

리팩토링은 **항상 Red → Green → Refactor → Cleanup** 순서로 한다.
실측 평균 소요: 컴포넌트 1 개당 1~3 시간.

### Phase 1 — Red (테스트만 먼저 작성)

1. ViewModel 시그니처(`UseFeatureOptions`, `UseFeatureResult`)를 결정한다.
   기존 컴포넌트의 props/handler 를 훑으며 “ViewModel 이 노출해야 할 표면” 을 적는다.
2. `hooks/__tests__/useFeature.test.ts` 를 만들고
   **검증 목록 주석을 파일 최상단에 적는다** — `useAIGenerateInline.test.ts:1-15` 처럼
   번호 매긴 시나리오 목록.
3. zustand store, react-router, lucide-react 등을 `vi.mock()` 한다. 외부 API
   (`aiApi`, `historyApi`)도 mock — 실 네트워크 콜은 절대 없게.
4. 모든 테스트가 **실패하는 상태(import 에러)** 로 둔 채 commit하지 말고,
   Phase 2 에서 초기 훅을 만든 뒤 Green 으로 갈 때 1차 commit.

### Phase 2 — Green (최소 구현)

1. `hooks/useFeature.ts` 를 만든다. 기존 컴포넌트에서 state/handler/effect
   블록을 **그대로 복사** 한 뒤, 시그니처에 맞춰 return 객체를 구성한다.
2. `pnpm --filter @d-sket/canvas-frontend exec vitest run src/hooks/__tests__/useFeature.test.ts` 가 모두 통과할 때까지
   훅을 다듬는다.
3. 테스트 통과 시점에 1차 commit — 메시지 형식:
   ```
   refactor(fe): #1155-N use<Feature> ViewModel 추출 — TDD <pass>/<total>
   ```

### Phase 3 — Refactor (View 정리)

1. View 에서 복사 원본을 모두 제거하고 `const vm = useFeature(...)` 로 교체.
2. 하위 컴포넌트(`PromptInput`, `DiagramTypeSelector` 등)에 vm 의 일부만
   prop 으로 내려준다 — vm 자체를 통째로 넘기지 않는다.
3. 기존 컴포넌트 테스트(`__tests__/Component.test.tsx`)가 있으면 props 변경에 맞춰 수정.
4. `pnpm --filter @d-sket/canvas-frontend type-check && pnpm --filter @d-sket/canvas-frontend lint` 통과 확인.

### Phase 4 — Cleanup

1. **Model 누수 없는지 점검**: View 에 `useStore` import 가 남아 있다면
   ViewModel 로 옮길 후보다.
2. **순수 함수 분리**: 분기/매핑 로직이 8 줄 이상이면 모듈 레벨 함수로 export
   하고 별도 단위 테스트 추가 (`detectDiagramMode` 패턴).
3. **상수 hoist**: 렌더마다 재할당되는 상수/맵을 모듈 레벨로 끌어올린다.
4. **dead code 제거**: 컴파일 통과 후에도 import 되지 않는 헬퍼/타입을 삭제.
5. PR 본문에 “테스트 N/N 통과”, 사용된 모킹, 알려진 한계 명시.

---

## 7. 사례 카탈로그

| 이슈 | 컴포넌트 | ViewModel | 테스트 | 핵심 포인트 |
|------|----------|-----------|--------|-------------|
| `#1155-1` | `components/ai/AIGenerateInline.tsx` | `hooks/useAIGenerateInline.ts` | 10/10 | 1-pass/2-pass 분기, `executeGeneration` 내 `placementOffset` 계산, recommend 실패 → auto 폴백 |
| `#1155-2` | `components/canvas/NodePalette.tsx` | `hooks/useNodePalette.ts` | 13/13 (순수 함수 7 + 훅 6) | `detectDiagramMode` 순수 함수 export, `MODES`/`nodeConfigByType` 모듈 상수, touch DnD |
| `#1155-3` | `pages/Editor.tsx` (CanvasEditorInner) | `hooks/useEditor.ts` | 12/12 | 도메인 훅 조합(canvas/collab/autoSave/gestures), `isAnyModalOpen` 등 파생, page title/body scroll effect |
| `#1155-4` | `components/history/HistoryBrowser.tsx` | `hooks/useHistoryBrowser.ts` | 17/17 | 무한스크롤 + 날짜 그룹핑 + 필터, `flatItems` 가상화 입력 파생, `ResizeObserver` 만 View 잔류 |
| `#1155-5` | `components/meeting/RelationSuggestionPanel.tsx` | `hooks/useRelationSuggestion.ts` | 11/11 | 제외 토글 + 파생 acceptedRelations, source/target entity 제외 시 관계 자동 제외, empty guard |

`#1155-3` 은 ViewModel 이 “여러 도메인 훅을 조합하는 orchestrator” 역할을 맡은
사례다. 단일 store 가 아닌 **여러 sub-hook (`useEditorCanvas`, `useEditorCollaboration`,
`useEditorAutoSave`, `useEditorGestures`, `useAIGeneration` 등) 을 한 ViewModel 이
조립**해 View(`CanvasEditorInner`) 에 단일 vm 객체로 노출하는 패턴 — 페이지
수준 컴포넌트가 거대해질 때 참고.

### 7.1 빠른 발췌 — `useAIGenerateInline`

**복잡도**: form 5종 + store 5종 + 2-pass recommendation flow + viewport 측정.
**핵심 추출**: `handleGenerate` 가 분기를 모두 흡수 (`useAIGenerateInline.ts:199-230`)

```ts
const handleGenerate = useCallback(async () => {
  if (!canGenerate) return;
  if (!isAutoMode)            return await executeGeneration(diagramType);
  if (autoMode === '1-pass')  return await executeGeneration('auto');
  // 2-pass: recommend → 사용자 confirm 대기
  setIsRecommending(true);
  try {
    const result = await aiApi.recommendDiagramType(prompt);
    setRecommendation(result);
    setConfirmedType(result.recommendedType);
  } catch {
    // 폴백: 1-pass 로 즉시 실행
    await executeGeneration('auto');
  } finally {
    setIsRecommending(false);
  }
}, [...]);
```

테스트는 “1-pass 호출 / 2-pass recommend / 폴백” 을 각각 검증
(`useAIGenerateInline.test.ts:107-179`).

### 7.2 빠른 발췌 — `useNodePalette` 의 순수 함수 패턴

```ts
export function detectDiagramMode(nodes: CanvasNode[]): DiagramMode {
  const typeCount: Record<string, number> = {};
  for (const node of nodes) if (node.type) typeCount[node.type] = (typeCount[node.type] ?? 0) + 1;
  if (typeCount['erd-entity'])                                     return 'erd';
  if (typeCount['flowchart-start'] || typeCount['flowchart-decision']) return 'flowchart';
  // ...
  return 'free';
}
```

훅이 `detectDiagramMode(nodes)` 만 호출 → 입력/출력 단위 테스트로 회귀 차단.

---

## 8. 새 컴포넌트 추가 가이드 (체크리스트)

새로 화면/패널을 만든다면 **컴포넌트 1 개를 만들기 전에 ViewModel 부터** 설계한다.

```
□ 1. UseFeatureOptions / UseFeatureResult 인터페이스 작성
□ 2. hooks/__tests__/use<Feature>.test.ts 의 검증 목록(주석) 작성 — 최소 5~10 시나리오
□ 3. zustand 의존성 정리 — 어느 셀렉터 훅을 쓸지 결정
□ 4. 외부 API 콜이 있으면 lib/api/ 함수로 추출
□ 5. hooks/use<Feature>.ts 작성 → 테스트 Green
□ 6. components/<domain>/<Feature>.tsx 작성 — vm 만 소비, JSX + Tailwind 만 책임
□ 7. View 가 store import 안 하는지 grep — `import .*from '@/store'` 이 0 이어야 정상
□ 8. typecheck + lint + 단위 테스트 전부 통과
□ 9. PR 본문에 “테스트 N/N 통과”, 모킹 목록, View 줄 수 변화 기록
```

> 컴포넌트가 매우 단순(< 50 줄, 부수효과 없음)하면 ViewModel 을 강제하지 않는다.
> 단, **부수효과가 1 개라도 들어가는 순간 ViewModel 로 빼는 게 빠르다.**

---

## 9. 안티패턴 (자주 마주친 함정)

1. **View 안에서 `useEffect(() => fetchX(), [])`** — 100% ViewModel 로 옮길 것.
2. **ViewModel 이 JSX 반환** — `useFeature` 가 `ReactNode` 를 리턴하면 그건 컴포넌트지 ViewModel 이 아님.
3. **store action 을 View 가 직접 호출** — `useAIStore().startGeneration()` 을
   View 에서 부르면 테스트 mock 표면이 두 곳으로 갈라진다.
4. **vm 객체 통째 prop 전달** — `<Child vm={vm} />` 은 view 격리를 깨뜨린다.
   필요한 필드만 골라 내려준다.
5. **테스트에서 실 zustand store 사용** — `vi.mock('@/store/aiStore', ...)` 로
   mock 하지 않으면 동시 실행 시 다른 테스트와 상태가 섞인다.
6. **`renderHook` 외부에서 setState 호출** — `act(() => result.current.setX(...))`
   를 누락하면 React 가 경고를 띄우거나 false-pass 가 발생한다.

---

## 10. 관련 문서

- 백엔드 컨벤션: [/docs/backend.md](../../../docs/backend.md)
- 프론트 일반 가이드: [/docs/frontend.md](../../../docs/frontend.md)
- 테스트 전략: [/docs/testing.md](../../../docs/testing.md)
- AI 모듈 기여 가이드: [./../src/components/ai/CONTRIBUTING.md](../src/components/ai/CONTRIBUTING.md)

---

> 이 문서는 #1171 의 산출물이며, 새 MVVM 사례가 추가될 때마다 §7 카탈로그를 갱신한다.
