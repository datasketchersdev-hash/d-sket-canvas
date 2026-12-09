/**
 * EmbedViewer — iframe 읽기전용 캔버스 뷰어
 *
 * /embed/:token 라우트에서 렌더링.
 * SharedCanvasViewer 기반이나 UI 크롬(헤더/배너/CTA) 없이 캔버스만 표시.
 * X-Frame-Options 는 BE에서 /embed/* 경로 허용 처리.
 *
 * 이슈: #912
 */

import { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  BackgroundVariant,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Loader2,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { getSharedCanvas } from '@/lib/api/sharing';
import { ShareApiError } from '@/lib/api/sharing';
import { fromJSONCanvasNode, fromJSONCanvasEdge } from '@/lib/api/transformers';
import { nodeTypes } from '@/components/canvas/nodes';
import { edgeTypes, defaultEdgeOptions } from '@/components/canvas/edges';
import type { CanvasNode, CanvasEdge } from '@/types/canvas';

// ─── 상태 타입 ────────────────────────────────────────────────────────────────

type EmbedState =
  | { stage: 'loading' }
  | { stage: 'ready'; nodes: CanvasNode[]; edges: CanvasEdge[]; title: string }
  | { stage: 'error'; message: string };

// ─── 메인 컴포넌트 ─────────────────────────────────────────────────────────────

export default function EmbedViewer() {
  return (
    <ReactFlowProvider>
      <EmbedViewerInner />
    </ReactFlowProvider>
  );
}

function EmbedViewerInner() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<EmbedState>({ stage: 'loading' });
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const TOKEN_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;
    if (!token || !TOKEN_REGEX.test(token)) {
      setState({ stage: 'error', message: '유효하지 않은 임베드 링크입니다.' });
      return;
    }

    const controller = new AbortController();
    controllerRef.current = controller;

    getSharedCanvas(token, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setState({
          stage: 'ready',
          nodes: res.nodes.map(fromJSONCanvasNode),
          edges: res.edges.map(fromJSONCanvasEdge),
          title: res.title,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        let message = '캔버스를 불러올 수 없습니다.';
        if (err instanceof ShareApiError) {
          if (err.status === 410) message = '만료된 링크입니다.';
          else if (err.status === 404) message = '존재하지 않는 링크입니다.';
          else if (err.status === 403) message = '접근 권한이 없습니다.';
        }
        setState({ stage: 'error', message });
      });

    return () => {
      controller.abort();
    };
  }, [token]);

  const shareUrl = `${window.location.origin}/share/${token}`;

  // ─── 로딩 ──────────────────────────────────────────────────────────────────
  if (state.stage === 'loading') {
    return (
      <div className="flex h-dvh items-center justify-center bg-[var(--color-background)]">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--color-text-secondary)]" />
      </div>
    );
  }

  // ─── 에러 ──────────────────────────────────────────────────────────────────
  if (state.stage === 'error') {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-[var(--color-background)] p-4 text-center">
        <AlertCircle className="h-8 w-8 text-[var(--color-text-tertiary)]" />
        <p className="text-sm text-[var(--color-text-secondary)]">{state.message}</p>
      </div>
    );
  }

  // ─── Ready — 읽기전용 캔버스 ────────────────────────────────────────────────
  const { nodes, edges, title } = state;

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[var(--color-canvas-bg)]">
      <ReactFlow
        nodes={nodes.map((n) => ({
          ...n,
          position: n.position ?? { x: 0, y: 0 },
        }))}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        fitView
        fitViewOptions={{ padding: 0.1 }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        panOnDrag
        zoomOnScroll
        zoomOnPinch
        preventScrolling
        proOptions={{ hideAttribution: true }}
        className="h-full w-full"
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} className="opacity-30" />
        <Controls showInteractive={false} />
      </ReactFlow>

      {/* 워터마크 — 우측 하단 */}
      <a
        href={shareUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={`${title} — D-Sket Canvas에서 보기`}
        className={[
          'absolute bottom-3 right-3 z-10',
          'flex items-center gap-1 rounded-lg',
          'border border-[var(--glass-border)]',
          'bg-[var(--glass-bg-bar)] backdrop-blur-sm',
          'px-2.5 py-1.5 text-[11px] font-medium',
          'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
          'transition-colors shadow-sm',
        ].join(' ')}
        aria-label="D-Sket Canvas에서 원본 보기"
      >
        <span className="font-semibold text-[var(--color-primary)]">D-Sket</span>
        <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
      </a>
    </div>
  );
}
