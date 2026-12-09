/**
 * AI API — barrel re-export
 *
 * 도메인별 분리 파일:
 *   - aiApi.ts:      AI 생성, SSE 스트리밍, 템플릿, 히스토리
 *   - creditApi.ts:  크레딧 잔액/거래/사용량/구매
 *   - meetingApi.ts: 미팅 세션 REST 클라이언트
 */

export { aiApi, defaultTemplates } from './aiApi';
export { creditApi } from './creditApi';
export {
  meetingApi,
  type MeetingStartRequest,
  type MeetingStartResponse,
  type MeetingTranscriptRequest,
} from './meetingApi';

// default export: backward compatibility
import { aiApi } from './aiApi';
import { creditApi } from './creditApi';

export default {
  ...aiApi,
  ...creditApi,
};
