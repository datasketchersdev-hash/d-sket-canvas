import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { FitViewOptions } from '@xyflow/react';

import { useCanvasMeta, useCanvasStatus, useCanvasSettings } from '@/store/canvasStore';
import { getCanvas } from '@/lib/api/canvas';
import { beginCanvasPersistence, endCanvasPersistence, initializeCanvasPersistence } from '@/lib/canvasPersistence';
import { ApiError } from '@/lib/api/client';
import { loggers } from '@/lib/logger';
import { isGuestCanvasId } from '@/lib/guestCanvas';
import { loadGuestCanvas } from '@/lib/guestCanvasStore';
import { DEFAULT_SHOW_MINIMAP } from '@/lib/canvasUiDefaults';

/** #347: Maximum time (ms) to wait for canvas load before showing error */
const CANVAS_LOAD_TIMEOUT_MS = 30_000;

const log = loggers.editor;

interface UseCanvasLoaderOptions {
  canvasId: string | undefined;
  fitView: (options?: FitViewOptions) => void;
}

interface UseCanvasLoaderReturn {
  error: string | null;
  isGridVisible: boolean;
  setIsGridVisible: React.Dispatch<React.SetStateAction<boolean>>;
  isMinimapVisible: boolean;
  setIsMinimapVisible: React.Dispatch<React.SetStateAction<boolean>>;
}

/**
 * REFACTOR-EDITOR-002: 캔버스 로딩 + UI 상태 초기화 훅
 * - 캔버스 데이터 비동기 로드 (isMounted 패턴으로 race condition 방지)
 * - GRID-002: 첫 로드 완료 시 settings 값으로 isGridVisible / isMinimapVisible 동기화
 */
export function useCanvasLoader({ canvasId, fitView }: UseCanvasLoaderOptions): UseCanvasLoaderReturn {
  const { t } = useTranslation('canvas');
  const navigate = useNavigate();
  const { setCanvas, clearCanvas } = useCanvasMeta();
  const { isLoading, setLoading, setLastSavedAt } = useCanvasStatus();
  const settings = useCanvasSettings();

  const [error, setError] = useState<string | null>(null);

  // GRID-001: settings.gridEnabled로 초기화하여 설정 다이얼로그와 동기화
  const [isGridVisible, setIsGridVisible] = useState(() => settings.gridEnabled ?? true);

  // MINIMAP-001: 캔버스 진입 시 미니맵은 항상 숨김으로 시작한다.
  const [isMinimapVisible, setIsMinimapVisible] = useState(DEFAULT_SHOW_MINIMAP);

  useEffect(() => {
    let isMounted = true;
    let fitViewTimer: ReturnType<typeof setTimeout> | null = null;
    // #347: AbortController for load timeout
    const loadAbortController = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    if (!canvasId) {
      navigate('/');
      return;
    }
    const persistenceVisit = isGuestCanvasId(canvasId) ? null : beginCanvasPersistence(canvasId);

    const loadCanvas = async () => {
      if (!isMounted) return;
      log.info('Canvas load started', { canvasId });
      // FE-CANVAS-CRASH-001: clear stale canvasId so the WS operation:applied guard
      // (`storeState.canvasId !== canvasId`) correctly drops incoming ops during the
      // async getCanvas() window. Without this, a previous canvas's id stays in the
      // store and allows ops to slip through before setCanvas() is called.
      clearCanvas();
      setLoading(true);
      setError(null);

      // #347: Set load timeout — if canvas doesn't load within limit, show error
      timeoutId = setTimeout(() => {
        if (isMounted && !loadAbortController.signal.aborted) {
          loadAbortController.abort();
          setError(t('error.loadTimeout'));
          setLoading(false);
        }
      }, CANVAS_LOAD_TIMEOUT_MS);

      try {
        // #28: Guest canvas is browser-local and must never call the canvas API.
        const canvas = isGuestCanvasId(canvasId)
          ? await loadGuestCanvas()
          : await getCanvas(canvasId, loadAbortController.signal);

        if (loadAbortController.signal.aborted || !isMounted) return;

        log.info('Canvas load succeeded', {
          canvasId,
          nodeCount: canvas.nodes?.length ?? 0,
          edgeCount: canvas.edges?.length ?? 0,
        });

        setCanvas(
          canvas.id,
          canvas.name,
          canvas.nodes,
          canvas.edges,
          canvas.viewport,
          canvas.settings,
        );
        // Loaded server content is already persisted; display its actual save time.
        if (canvas.updatedAt) setLastSavedAt(canvas.updatedAt);
        if (persistenceVisit && 'version' in canvas) initializeCanvasPersistence(canvas, persistenceVisit);

        fitViewTimer = setTimeout(() => {
          if (isMounted) {
            const meetingCards = canvas.nodes.filter(node => node.data.speakerTurns?.length);
            const meetingOnly = canvas.nodes.every(node => node.data.speakerTurns?.length || node.data.diagramRole
              || node.id.startsWith('meeting-') || /^(회의 전사본|Meeting transcript)/i.test(node.data.text ?? ''));
            if (window.innerWidth <= 640 && meetingOnly && meetingCards.length) {
              const first = meetingCards.reduce((a, b) => a.data.speakerTurns![0]!.startMs <= b.data.speakerTurns![0]!.startMs ? a : b);
              fitView({ nodes: [{ id: first.id }], padding: 0.08, duration: 300, maxZoom: 1.1 });
            } else fitView({ padding: 0.2, duration: 300, maxZoom: 1 });
          }
        }, 100);
      } catch (err) {
        if (loadAbortController.signal.aborted) return;
        if (isMounted) {
          log.error('Canvas load failed', { canvasId, error: err });
          // #839: Distinguish 404 (deleted/not found) from network errors
          if (err instanceof ApiError && err.status === 404) {
            setError(t('error.canvasNotFound'));
          } else if (err instanceof ApiError && err.status === 403) {
            setError(t('error.canvasAccessDenied'));
          } else {
            setError(err instanceof Error ? err.message : t('error.loadFailed'));
          }
        }
      } finally {
        if (timeoutId !== null) clearTimeout(timeoutId);
        if (isMounted && !loadAbortController.signal.aborted) {
          setLoading(false);
          log.debug('Canvas load finished', { canvasId });
        }
      }
    };

    loadCanvas();

    return () => {
      isMounted = false;
      if (persistenceVisit) endCanvasPersistence(persistenceVisit);
      loadAbortController.abort();
      if (fitViewTimer !== null) clearTimeout(fitViewTimer);
      if (timeoutId !== null) clearTimeout(timeoutId);
    };
  }, [canvasId, navigate, setCanvas, setLoading, setLastSavedAt, clearCanvas, fitView, t]);

  // GRID-002: 캔버스 로드 완료 후 settings가 확정되면 로컬 UI 상태를 동기화
  // isGridVisible / isMinimapVisible의 초기값이 빈 settings 기본값으로 세팅되는 문제 방지
  const isLoadingRef = useRef(true);
  useEffect(() => {
    if (isLoading) {
      isLoadingRef.current = true;
      return;
    }
    if (isLoadingRef.current) {
      isLoadingRef.current = false;
      setIsGridVisible(settings.gridEnabled ?? true);
      setIsMinimapVisible(DEFAULT_SHOW_MINIMAP);
    }
  }, [isLoading, settings.gridEnabled, settings.showMinimap]);

  return { error, isGridVisible, setIsGridVisible, isMinimapVisible, setIsMinimapVisible };
}
