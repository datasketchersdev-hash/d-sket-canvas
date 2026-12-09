/**
 * 전역 타입 선언
 * 외부 스크립트(Tawk.to 등)가 window에 노출하는 객체에 대한 타입 정의
 */

/**
 * Tawk.to 위젯 API
 * @see https://developer.tawk.to/jsapi/
 */
interface TawkAPI {
  /** 채팅 위젯을 표시합니다. */
  showWidget?: () => void;
  /** 채팅 위젯을 숨깁니다. */
  hideWidget?: () => void;
  /** 채팅 창을 최대화합니다. */
  maximize?: () => void;
  /** 채팅 창을 최소화합니다. */
  minimize?: () => void;
  /** 로그인된 방문자 정보를 설정합니다. */
  setAttributes?: (
    attributes: Record<string, string | number | boolean>,
    callback?: (error: Error | null) => void
  ) => void;
  /** 이벤트 리스너를 등록합니다. */
  onLoad?: () => void;
}

declare global {
  interface Window {
    /** Tawk.to 위젯 공개 API */
    Tawk_API: TawkAPI;
    /** Tawk.to 스크립트 로드 시작 타임스탬프 */
    Tawk_LoadStart: Date;
  }
}

export {};
