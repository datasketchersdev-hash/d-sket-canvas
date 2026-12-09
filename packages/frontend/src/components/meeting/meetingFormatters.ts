/**
 * meetingFormatters — 회의 히스토리 패널 공통 포맷 유틸리티
 *
 * formatDuration, formatTime, formatOffsetMs, dateSectionLabel, dateKey
 */

import i18next from 'i18next';
import { getI18nLocale } from '@/lib/utils';

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return i18next.t('meeting:history.durationSec', { count: s });
  if (s === 0) return i18next.t('meeting:history.durationMin', { count: m });
  return i18next.t('meeting:history.durationFull', { min: m, sec: s });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(getI18nLocale(), {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatOffsetMs(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * 날짜 그룹 레이블: 오늘 / 어제 / N일 전 / 연월일
 */
export function dateSectionLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diffDays = Math.floor(
    (now.setHours(0, 0, 0, 0) - d.setHours(0, 0, 0, 0)) / 86_400_000,
  );
  if (diffDays === 0) return i18next.t('meeting:history.today');
  if (diffDays === 1) return i18next.t('meeting:history.yesterday');
  if (diffDays < 7)  return i18next.t('meeting:history.daysAgo', { count: diffDays });
  return new Date(iso).toLocaleDateString(getI18nLocale(), {
    year: 'numeric', month: 'long', day: 'numeric',
  });
}

/** 날짜 문자열을 그룹 key로 변환 (YYYY-MM-DD) */
export function dateKey(iso: string): string {
  return iso.slice(0, 10);
}
