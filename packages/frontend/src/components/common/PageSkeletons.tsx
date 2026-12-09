/**
 * PageSkeletons — 페이지별 Suspense/로딩 스켈레톤
 *
 * 각 페이지의 최종 레이아웃과 최대한 유사한 형태로 렌더링해
 * 레이아웃 시프트(CLS)를 최소화합니다.
 *
 * 사용처:
 *   App.tsx : Suspense fallback (lazy chunk 로딩 중)
 *   Editor.tsx : isLoading=true 시 캔버스 데이터 로딩 중
 */

import type * as React from 'react';
import { memo } from 'react';
import { cn } from '@/lib/utils';

// ── Reusable primitives ───────────────────────────────────────────────────────

/** 단일 pulse 사각형 블록 */
function Bone({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-lg bg-[var(--color-border)]',
        className,
      )}
      style={style}
      aria-hidden="true"
    />
  );
}

// ── HomeSkeleton ──────────────────────────────────────────────────────────────

/**
 * 대시보드(Home) 로딩 스켈레톤
 * 툴바 + 4-카드 그리드 레이아웃을 흉내냄
 */
export const HomeSkeleton = memo(function HomeSkeleton() {
  return (
    <div
      className="min-h-screen bg-[var(--color-background)] p-6"
      aria-label="대시보드 로딩 중"
      aria-busy="true"
      data-testid="home-skeleton"
    >
      {/* 상단 툴바 영역 */}
      <div className="mb-6 flex items-center justify-between">
        <Bone className="h-7 w-40" />
        <div className="flex gap-2">
          <Bone className="h-9 w-24" />
          <Bone className="h-9 w-24" />
        </div>
      </div>

      {/* 검색 + 정렬 바 */}
      <div className="mb-6 flex items-center gap-3">
        <Bone className="h-9 flex-1 max-w-xs" />
        <Bone className="h-9 w-28" />
        <Bone className="h-9 w-20" />
      </div>

      {/* 카드 그리드 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="animate-pulse overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)]"
          >
            {/* 썸네일 */}
            <div className="aspect-video bg-[var(--color-background-secondary)]" />
            {/* 메타 */}
            <div className="space-y-2 p-4">
              <Bone className="h-4 w-3/4" />
              <Bone className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});

// ── EditorSkeleton ────────────────────────────────────────────────────────────

/**
 * 캔버스 에디터 로딩 스켈레톤
 * 미니멀 디자인: dot grid 배경 + 중앙 아이콘 + 로딩 텍스트
 */
export const EditorSkeleton = memo(function EditorSkeleton() {
  return (
    <div
      className="editor-skeleton-enter flex h-screen w-full items-center justify-center bg-[var(--color-background)]"
      aria-label="캔버스 로딩 중"
      aria-busy="true"
      data-testid="editor-skeleton"
    >
      {/* dot grid background */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.05] pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <pattern id="skel-dot" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="currentColor" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#skel-dot)" />
      </svg>

      {/* 중앙 로딩 인디케이터 */}
      <div className="relative flex flex-col items-center gap-4">
        {/* 아이콘 + shimmer ring */}
        <div className="relative flex h-16 w-16 items-center justify-center">
          {/* 바깥 shimmer ring */}
          <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-primary-400 to-purple-500 opacity-20 animate-pulse" />
          {/* 아이콘 컨테이너 */}
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-500 to-purple-600 shadow-2xl shadow-primary-500/30">
            <svg
              className="h-7 w-7 text-white"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {/* Box/Canvas 아이콘 */}
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <path d="M3 9h18M9 21V9" />
            </svg>
          </div>
        </div>

        {/* 로딩 텍스트 */}
        <div className="flex flex-col items-center gap-1.5">
          <p className="text-sm font-medium text-[var(--color-text-secondary)] animate-pulse">
            캔버스 불러오는 중
          </p>
          {/* 작은 dot 인디케이터 */}
          <div className="flex gap-1">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="h-1.5 w-1.5 rounded-full bg-primary-400 animate-pulse"
                style={{ animationDelay: `${i * 200}ms` }}
                aria-hidden="true"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});

// ── AuthSkeleton ──────────────────────────────────────────────────────────────

/**
 * 로그인/회원가입 페이지 스켈레톤
 */
export const AuthSkeleton = memo(function AuthSkeleton() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-[var(--color-background)] p-4"
      aria-label="페이지 로딩 중"
      aria-busy="true"
      data-testid="auth-skeleton"
    >
      <div className="w-full max-w-md animate-pulse space-y-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8">
        {/* 로고 */}
        <div className="flex justify-center">
          <Bone className="h-10 w-24" />
        </div>
        {/* 제목 */}
        <Bone className="mx-auto h-6 w-1/2" />
        {/* 입력 필드 */}
        <div className="space-y-3 pt-2">
          <Bone className="h-11 w-full" />
          <Bone className="h-11 w-full" />
        </div>
        {/* 버튼 */}
        <Bone className="h-11 w-full rounded-xl" />
        {/* 소셜 로그인 */}
        <div className="flex gap-3 pt-1">
          <Bone className="h-10 flex-1" />
          <Bone className="h-10 flex-1" />
        </div>
      </div>
    </div>
  );
});

// ── SettingsSkeleton ──────────────────────────────────────────────────────────

/**
 * 설정 페이지 스켈레톤
 */
export const SettingsSkeleton = memo(function SettingsSkeleton() {
  return (
    <div
      className="mx-auto max-w-2xl space-y-6 p-6"
      aria-label="설정 로딩 중"
      aria-busy="true"
      data-testid="settings-skeleton"
    >
      <Bone className="h-8 w-32" />
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse space-y-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5"
        >
          <Bone className="h-5 w-40" />
          <Bone className="h-4 w-2/3" />
          <Bone className="h-10 w-full" />
        </div>
      ))}
    </div>
  );
});

// ── BillingSkeleton ───────────────────────────────────────────────────────────

/**
 * 결제/구독 페이지 스켈레톤
 * 탭 네비게이션 + Overview 레이아웃(UsageDashboard + SubscriptionManagement)을 흉내냄
 */
export const BillingSkeleton = memo(function BillingSkeleton() {
  return (
    <div
      className="space-y-6"
      aria-label="결제 정보 로딩 중"
      aria-busy="true"
      data-testid="billing-skeleton"
    >
      {/* 탭 네비게이션 */}
      <div className="flex gap-6 border-b border-[var(--color-border)] pb-0">
        {[88, 72, 76, 76].map((w, i) => (
          <Bone
            key={i}
            className="h-9 rounded-b-none rounded-t-md"
            style={{ width: w }}
          />
        ))}
      </div>

      {/* 사용량 대시보드 카드 */}
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 space-y-4">
        <Bone className="h-5 w-32" />
        <div className="grid grid-cols-3 gap-4">
          <Bone className="h-20 rounded-xl" />
          <Bone className="h-20 rounded-xl" />
          <Bone className="h-20 rounded-xl" />
        </div>
        <Bone className="h-2 w-full rounded-full" />
        <Bone className="h-4 w-3/4" />
      </div>

      {/* 구독 관리 카드 */}
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <Bone className="h-5 w-44" />
          <Bone className="h-8 w-28 rounded-lg" />
        </div>
        <Bone className="h-4 w-56" />
        <div className="grid grid-cols-2 gap-3">
          <Bone className="h-14 rounded-lg" />
          <Bone className="h-14 rounded-lg" />
        </div>
      </div>
    </div>
  );
});

// ── GenericPageSkeleton ───────────────────────────────────────────────────────

/**
 * 범용 페이지 스켈레톤 — 특화 스켈레톤이 없는 페이지용
 */
export const GenericPageSkeleton = memo(function GenericPageSkeleton() {
  return (
    <div
      className="min-h-screen animate-pulse space-y-4 bg-[var(--color-background)] p-6"
      aria-label="페이지 로딩 중"
      aria-busy="true"
      data-testid="generic-page-skeleton"
    >
      <Bone className="h-8 w-48" />
      <Bone className="h-4 w-full max-w-lg" />
      <div className="grid gap-4 pt-4 sm:grid-cols-2">
        <Bone className="h-40 rounded-xl" />
        <Bone className="h-40 rounded-xl" />
        <Bone className="h-40 rounded-xl" />
        <Bone className="h-40 rounded-xl" />
      </div>
    </div>
  );
});
