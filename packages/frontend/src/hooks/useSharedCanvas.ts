/**
 * useSharedCanvas
 * 공유 캔버스 초기 로드, 비밀번호 인증, ViewerState 상태 관리
 *
 * #543: SharedCanvasViewer.tsx 인라인 비즈니스 로직 훅 추출
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { getSharedCanvas, verifyShareLinkPassword } from '@/lib/api/sharing';
import { ShareApiError } from '@/lib/api/sharing';
import { fromJSONCanvasNode, fromJSONCanvasEdge } from '@/lib/api/transformers';
import type { CanvasNode, CanvasEdge } from '@/types/canvas';
import type { AccessShareLinkResponse } from '@/lib/api/sharing';

// ─── Types ───────────────────────────────────────────────────────────────────

export type ShareErrorKind =
  | 'expired'
  | 'revoked'
  | 'max-uses'
  | 'not-found'
  | 'password'
  | 'unknown';

export type ViewerState =
  | { stage: 'loading' }
  | { stage: 'password'; token: string }
  | {
      stage: 'ready';
      nodes: CanvasNode[];
      edges: CanvasEdge[];
      title: string;
      canvasId: string;
      role: string;
    }
  | { stage: 'ready-basic'; canvas: AccessShareLinkResponse['canvas']; role: string }
  | { stage: 'error'; kind: ShareErrorKind };

export interface UseSharedCanvasReturn {
  state: ViewerState;
  password: string;
  passwordError: string;
  isVerifying: boolean;
  failCount: number;
  lockRemaining: number;
  MAX_FAIL_COUNT: number;
  setPassword: (value: string) => void;
  setPasswordError: (error: string) => void;
  handlePasswordSubmit: (e: React.FormEvent) => Promise<void>;
}

// ─── Classifier ──────────────────────────────────────────────────────────────

function classifyShareError(err: unknown): ShareErrorKind {
  if (!(err instanceof ShareApiError)) return 'unknown';
  const { status, message } = err;
  const msg = message.toLowerCase();

  if (status === 410) return 'expired';
  if (status === 404) return 'not-found';
  if (status === 403) {
    if (msg.includes('비밀번호') || msg.includes('password')) return 'password';
    // #880: max-uses 분류 추가
    if (msg.includes('max') || msg.includes('횟수') || msg.includes('limit') || msg.includes('초과'))
      return 'max-uses';
    // disabled(비활성) 및 revoked(취소) 모두 'revoked' UI로 표시
    return 'revoked';
  }
  return 'unknown';
}

// ─── Hook ────────────────────────────────────────────────────────────────────

// #403: token 유효성 검증 강화 — 빈 문자열, 너무 짧은 값, 허용되지 않는 문자 차단
const TOKEN_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;
const MAX_FAIL_COUNT = 5;

export function useSharedCanvas(token: string | undefined): UseSharedCanvasReturn {
  const { t } = useTranslation('common');

  const [state, setState] = useState<ViewerState>({ stage: 'loading' });
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  // #879: brute-force 방어 — 실패 횟수, 잠금, 카운트다운
  const [failCount, setFailCount] = useState(0);
  const [lockRemaining, setLockRemaining] = useState(0);
  const lockTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // lockTimer cleanup on unmount
  useEffect(() => {
    return () => {
      if (lockTimerRef.current) clearInterval(lockTimerRef.current);
    };
  }, []);

  // ── 초기 로드 ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!token || !TOKEN_REGEX.test(token)) {
      setState({ stage: 'error', kind: 'not-found' });
      return;
    }

    // #881: AbortController로 빠른 네비게이션 시 요청 누적 방지
    const controller = new AbortController();

    getSharedCanvas(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        // BUG-SHARE-VIEWER-003: JSON Canvas 1.0 → React Flow 형식 변환
        // BE 응답: { x, y, text, label, file } (플랫 구조)
        // FE 노드 컴포넌트 기대: { position: {x,y}, data: { text, label, file } }
        setState({
          stage: 'ready',
          nodes: res.nodes.map(fromJSONCanvasNode),
          edges: res.edges.map(fromJSONCanvasEdge),
          title: res.title,
          canvasId: res.canvasId,
          role: res.role,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const kind = classifyShareError(err);

        if (kind === 'password') {
          // 비밀번호 보호 → 비밀번호 입력 폼으로 전환
          setState({ stage: 'password', token });
        } else {
          setState({ stage: 'error', kind });
        }
      });

    return () => {
      controller.abort();
    };
  }, [token]);

  // ── 비밀번호 확인 ──────────────────────────────────────────────────────────
  const handlePasswordSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!token || !password.trim()) return;

      // #879: 잠금 상태 또는 인증 중 제출 차단
      if (lockRemaining > 0 || isVerifying) return;

      setIsVerifying(true);
      setPasswordError('');

      try {
        const res = await verifyShareLinkPassword(token, password.trim());
        // 비밀번호 링크는 BE에서 nodes/edges를 반환하지 않음 → 기본 정보만 표시
        setState({ stage: 'ready-basic', canvas: res.canvas, role: res.role });
      } catch (err: unknown) {
        const msg =
          err instanceof ShareApiError && err.status === 401
            ? t('share_viewer.incorrectPassword')
            : err instanceof Error
              ? err.message
              : t('share_viewer.passwordFailed');
        setPasswordError(msg);

        // #879: 실패 횟수 증가 및 지수 백오프 딜레이
        setFailCount((prev) => {
          const next = prev + 1;

          const startLockTimer = (lockSec: number) => {
            setLockRemaining(lockSec);
            if (lockTimerRef.current) clearInterval(lockTimerRef.current);
            lockTimerRef.current = setInterval(() => {
              setLockRemaining((r) => {
                if (r <= 1) {
                  clearInterval(lockTimerRef.current!);
                  lockTimerRef.current = null;
                  return 0;
                }
                return r - 1;
              });
            }, 1000);
          };

          if (next >= MAX_FAIL_COUNT) {
            // 5회 이상 실패 → 30초 고정 잠금
            startLockTimer(30);
          } else if (next > 0) {
            // 지수 백오프: 1s → 2s → 4s → 8s → ...
            const delayMs = Math.min(1000 * 2 ** (next - 1), 30000);
            startLockTimer(Math.ceil(delayMs / 1000));
          }

          return next;
        });
      } finally {
        setIsVerifying(false);
      }
    },
    [token, password, t, lockRemaining, isVerifying],
  );

  return {
    state,
    password,
    passwordError,
    isVerifying,
    failCount,
    lockRemaining,
    MAX_FAIL_COUNT,
    setPassword,
    setPasswordError,
    handlePasswordSubmit,
  };
}
