/**
 * Z-Index Scale — 프로젝트 전체 z-index 레이어 관리
 *
 * Tailwind 클래스와 inline style 모두에서 사용 가능.
 * 새로운 z-index 값이 필요하면 반드시 여기에 추가하고 사용할 것.
 *
 * ## 레이어 구조 (낮은 → 높은)
 *
 * | 레벨     | 값   | 용도                                      |
 * |----------|------|-------------------------------------------|
 * | base     | 0    | 기본 콘텐츠                                |
 * | raised   | 10   | 상대 위치 요소 (배지, 장식)                 |
 * | header   | 30   | 레이아웃 헤더, FAB                         |
 * | panel    | 40   | 사이드 패널 (히스토리, 댓글, AI챗, 노드팔레트) |
 * | dropdown | 50   | 드롭다운, 컨텍스트 메뉴, 다이얼로그, 토스트    |
 * | overlay  | 60   | 중첩 다이얼로그, 확인 모달, 툴팁             |
 * | toast    | 70   | NodeTapIndicator, 긴급 플로팅 UI           |
 * | modal    | 100  | 온보딩, 접근성 스킵 링크                    |
 * | critical | 200  | PlanLimitModal, CoachMark                 |
 */

export const Z_INDEX = {
  /** 기본 콘텐츠 */
  base: 0,
  /** 상대 위치 요소 — 배지, 장식 (z-10) */
  raised: 10,
  /** 레이아웃 헤더, 고정 FAB (z-30) */
  header: 30,
  /** 사이드 패널 — 히스토리, 댓글, AI챗 (z-40) */
  panel: 40,
  /** 드롭다운, 컨텍스트 메뉴, 다이얼로그, 토스트 (z-50) */
  dropdown: 50,
  /** 중첩 다이얼로그, 확인 모달, 툴팁 (z-60) */
  overlay: 60,
  /** NodeTapIndicator, 긴급 플로팅 UI (z-70) */
  floating: 70,
  /** 온보딩, 접근성 스킵 링크 (z-100) */
  modal: 100,
  /** PlanLimitModal, CoachMark — 최상위 차단 UI (z-200) */
  critical: 200,
} as const;

export type ZIndexLevel = keyof typeof Z_INDEX;
