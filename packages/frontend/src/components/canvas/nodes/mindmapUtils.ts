/**
 * Mindmap 노드 공통 유틸 — backward-compat thin re-export.
 *
 * #1259: 구현은 src/hooks/useMindmapUtils.ts ViewModel 모듈로 이전.
 * 본 파일은 기존 import 경로(`./mindmapUtils`) 호환을 위해 유지된다.
 */

export { COLORS, getColor, splitEmoji, type MindmapLevel } from '@/hooks/useMindmapUtils';
