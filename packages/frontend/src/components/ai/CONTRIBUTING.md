# AI 모듈 기여 가이드

`packages/frontend/src/components/ai/` — AI 캔버스 생성, BYOK, 채팅,
추천 패널 등 LLM 통합 UI 가 모이는 디렉토리. 본 가이드는 **이 모듈 안에서만**
적용되는 규칙이다. 일반 프론트 컨벤션은 [/docs/frontend.md](../../../../../docs/frontend.md)
참고.

---

## 1. 디렉토리 구조

```
components/ai/
├── AIGenerateInline.tsx      # 인라인 생성 패널 (기본 진입점)
├── AIChatFAB.tsx             # 채팅 FAB 버튼
├── AIChatPanel.tsx           # 대화형 AI 채팅
├── AIRecommendationCard.tsx  # 추천 결과 카드
├── AutoModeToggle.tsx        # 1-pass / 2-pass 토글
├── BYOKStatusBadge.tsx       # BYOK 상태 배지
├── CreditDisplay.tsx         # 크레딧 잔량 표시
├── DiagramTypeSelector.tsx   # 다이어그램 타입 선택기
├── GenerationProgress.tsx    # SSE 진행률 표시
├── PromptInput.tsx           # 프롬프트 입력 + 카운터
├── ProviderModelSelector.tsx # BYOK provider/model 선택
├── TemplateGallery.tsx       # 템플릿 갤러리
├── chat/                     # 채팅 하위 컴포넌트
└── __tests__/                # 컴포넌트 테스트
```

연관 ViewModel 은 `src/hooks/use<Feature>.ts` 에 둔다. AI 모듈 내부에는
ViewModel 을 만들지 않는다 — 일반 hooks 디렉토리 규칙을 따른다.

---

## 2. MVVM 분리 (필수)

> 자세한 패턴은 [`packages/frontend/docs/mvvm-pattern.md`](../../../docs/mvvm-pattern.md) 참고.

AI 컴포넌트는 다음 이유로 **반드시 MVVM 으로 작성한다**.

1. **분기 폭발**: 1-pass / 2-pass / non-auto / BYOK / 폴백 / 업그레이드 가드
   등 분기가 많아 View 안에 두면 회귀가 잦다.
2. **네트워크 IO**: `aiApi.recommendDiagramType`, `aiApi.startGeneration`,
   `aiApi.cancel` 등 외부 호출이 다수 — View 에서 호출하면 mock 표면이 갈라진다.
3. **SSE 라이프사이클**: 스트림 시작/취소/타임아웃 핸들링은 store + ViewModel
   계층에서 결정한다.

### 본 모듈에서 통용되는 MVVM 매핑

| View | ViewModel | Model |
|------|-----------|-------|
| `AIGenerateInline.tsx` | `hooks/useAIGenerateInline.ts` | `store/aiStore.ts` |
| `AIChatPanel.tsx` | (예정) `hooks/useAIChatPanel.ts` | `store/chatStore.ts` |
| `TemplateGallery.tsx` | 단순 — ViewModel 생략 가능 | `lib/api/templates.ts` |

새 패널/모달을 추가할 때:

1. **`UseFeatureOptions` / `UseFeatureResult` 인터페이스를 먼저 정의** —
   `useAIGenerateInline.ts:37-87` 모범.
2. ViewModel 안에 `executeGeneration` 같은 “orchestration 함수”를 두고,
   분기 핸들러(`handleGenerate`, `handleConfirmAndGenerate`)는 그것을
   호출만 하게 한다.
3. View 첫 줄은 **항상** `const vm = useFeature({...});` 로 시작.
4. 자식 컴포넌트(`PromptInput`, `DiagramTypeSelector` 등)에는 vm 의 일부
   필드만 선택적으로 prop 으로 내려준다 — vm 객체를 통째로 넘기지 않는다.

### 사례: `AIGenerateInline.tsx`

- View: 484 → ~150 줄 (#1155-1).
- ViewModel: 306 줄, 검증 시나리오 10/10 통과
  (`hooks/__tests__/useAIGenerateInline.test.ts`).
- Model: `aiStore.ts` 의 `startGeneration` 이 SSE 라이프사이클 책임.

---

## 3. TDD (필수)

AI 컴포넌트는 **TDD Phase 1~4** 를 따른다.
[`packages/frontend/docs/mvvm-pattern.md`](../../../docs/mvvm-pattern.md) §6 참고.

요약:

```
Phase 1 — Red    : 검증 목록 주석 + 시나리오 테스트만 먼저 작성
Phase 2 — Green  : ViewModel 구현 → vitest run 전부 통과
Phase 3 — Refactor: View 를 vm 만 소비하도록 정리
Phase 4 — Cleanup : 순수 함수 분리, 모듈 상수 hoist, dead code 제거
```

### vitest 모킹 규칙

```ts
vi.mock('@/store/aiStore', () => ({
  useAIStore: vi.fn(() => ({ startGeneration: vi.fn().mockResolvedValue(undefined) })),
  useIsGenerating: vi.fn(() => false),
  // ...selectors
}));

vi.mock('@/lib/api/ai', () => ({
  aiApi: { recommendDiagramType: vi.fn() },
}));

vi.mock('@xyflow/react', () => ({
  useReactFlow: vi.fn(() => ({ getViewport: vi.fn(() => ({ x: 0, y: 0, zoom: 1 })) })),
}));
```

- `aiApi.*` 는 **반드시** mock — 실 네트워크 콜 금지.
- React Flow 의 `useReactFlow` 는 viewport 측정에 사용 → 항상 mock.
- 테스트마다 `vi.clearAllMocks()` 후 mock 재구성.

---

## 4. AI 모듈 특화 컨벤션

### 4.1 BYOK / 크레딧 / 업그레이드 가드

- `useAIStore().isUpgradeRequired` 가 true 면 **모든 생성 액션이 비활성** 되어야 한다.
- View 는 `vm.isUpgradeRequired ? <UpgradeBanner/> : <PrimaryAction/>` 분기.
- BYOK 활성 시 `vm.isByokActive` 로 “🔑 Provider” 배지 노출.
  (`AIGenerateInline.tsx:60-72` 참고)

### 4.2 SSE 진행률

- 스트림 상태는 `aiStore` 안의 selector(`useGenerationProgress`)로 노출.
- ViewModel 은 selector 를 그대로 vm 결과로 흘려보낸다 — 추가 가공 금지.
- 타임아웃/취소는 store 안에서 `takeWhile + timeout` rxjs 파이프로 처리
  (백엔드 SSE 패턴과 페어).

### 4.3 다국어

- `i18n` 키는 `t('ai.<feature>.<state>')` 형태로 통일.
- ViewModel 이 라벨 문자열을 만들어야 할 때(예: `generateButtonLabel`)는
  **language 옵션을 받아 분기** 한다 (`useAIGenerateInline.ts:137-143`).
- View 는 `useTranslation()` 으로 i18n 키만 풀어 쓴다.

### 4.4 DiagramType 매핑

- DTO/Provider 양쪽에 enum 이 있다 — `'orgchart'` 가 정식 값, 레거시 `'org_chart'` 는
  변환기로 흡수. ViewModel/View 는 항상 정식 값 사용.
- `auto` 는 1-pass 즉시 생성 또는 2-pass recommend → confirm 흐름.

### 4.5 에러 처리

- `aiApi` 호출 실패 시 ViewModel 안에서 **`loggers.ai.warn` + 사용자 메시지 set**.
  (`useAIGenerateInline.ts:220-226` 참고)
- View 는 `vm.recommendError` 같은 메시지만 렌더 — 에러 분기 작성 금지.

---

## 5. PR 체크리스트

새 AI 컴포넌트 / 변경 PR 에 첨부:

```
□ ViewModel 추출 (또는 50줄 미만 단순 컴포넌트인지 명시)
□ vitest 시나리오 N/N 통과 — 검증 목록 PR 본문에 첨부
□ aiApi/store 모킹 일관성 (위 §3 패턴)
□ View 가 store/aiApi 직접 import 하지 않음 (grep 결과 0)
□ i18n 키 추가 시 ko/en 양쪽 등록
□ BYOK / 크레딧 / 업그레이드 가드 분기 검증
□ 백엔드 DTO 변경이 동반되면 별도 PR 또는 동일 PR 내 BE 변경 명시
□ typecheck + lint + 단위 테스트 통과
```

---

## 6. 관련 자료

- MVVM 패턴 가이드: [`packages/frontend/docs/mvvm-pattern.md`](../../../docs/mvvm-pattern.md)
- 프론트 일반 가이드: [/docs/frontend.md](../../../../../docs/frontend.md)
- 백엔드 BYOK 패턴: [/docs/backend.md](../../../../../docs/backend.md)
- AI 모듈 결정 타임라인: [/docs/decisions.md](../../../../../docs/decisions.md)
