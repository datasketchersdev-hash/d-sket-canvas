/**
 * Generation Progress Component
 * Shows real-time progress during AI canvas generation
 */

import { useEffect, useState, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { X, RefreshCw, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button } from '@d-sket/design-system';
import { useAIResourceVM } from '@/hooks/mvvm/useAIResourceVM';
import type { GeneratedCanvas, GenerateOptions } from '@/types/ai';
import { loggers } from '@/lib/logger';

interface GenerationProgressProps {
  taskId: string;
  onComplete: (result: GeneratedCanvas) => void;
  onCancel: () => void;
  prompt?: string;
  options?: GenerateOptions;
  className?: string;
}

/**
 * GenerationProgress - Show real-time generation progress
 */
export default function GenerationProgress({
  taskId: _taskId,
  onComplete,
  onCancel,
  prompt,
  options,
  className,
}: GenerationProgressProps) {
  const { t } = useTranslation('canvas');
  const {
    isGenerating,
    generationStep: currentStep,
    generatedNodes,
    generatedEdges,
    generationError: error,
    cancelGeneration,
    clearGeneration,
    startGeneration,
  } = useAIResourceVM();

  const [isCancelling, setIsCancelling] = useState(false);

  // Ref to prevent duplicate onComplete calls (Race Condition 방지)
  const completedRef = useRef(false);

  // Reset completedRef when starting a new generation
  useEffect(() => {
    if (isGenerating) {
      completedRef.current = false;
    }
  }, [isGenerating]);

  // Handle completion with duplicate call prevention
  useEffect(() => {
    // 생성 중이 아니고, 노드가 있고, 아직 complete를 호출하지 않은 경우
    if (!isGenerating && !error && generatedNodes.length > 0 && !completedRef.current) {
      completedRef.current = true;
      onComplete({
        nodes: generatedNodes,
        edges: generatedEdges,
        creditsUsed: 0, // Will be updated from server response
      });
    }
  }, [isGenerating, error, generatedNodes, generatedEdges, onComplete]);

  // Safe cancel handler with state check
  const handleCancel = useCallback(async () => {
    // 이미 생성 중이 아니거나 취소 중이면 무시
    if (!isGenerating || isCancelling) {
      onCancel();
      return;
    }

    setIsCancelling(true);
    try {
      await cancelGeneration();
    } catch (err) {
      // 이미 실패/완료된 태스크 취소 시도는 무시
      // 상태는 이미 cancelGeneration에서 초기화됨
      loggers.ai.warn('Cancel request failed (task may have already completed):', err);
    } finally {
      setIsCancelling(false);
      onCancel();
    }
  }, [isGenerating, isCancelling, cancelGeneration, onCancel]);

  const handleRetry = async () => {
    clearGeneration();
    if (prompt && options) {
      await startGeneration(prompt, options);
    }
  };

  // Error state
  if (error) {
    return (
      <div className={cn('rounded-lg border border-error-200 bg-error-50 p-6 dark:border-error-800 dark:bg-error-950', className)}>
        <div className="flex items-start gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-error-100 dark:bg-error-900">
            <AlertCircle className="h-5 w-5 text-error-600 dark:text-error-400" />
          </div>
          <div className="flex-1">
            <h3 className="font-medium text-error-900 dark:text-error-100">
              Generation Failed
            </h3>
            <p className="mt-1 text-sm text-error-700 dark:text-error-300">
              {error}
            </p>
            <div className="mt-4 flex gap-2">
              <Button variant="outline" size="sm" onClick={handleRetry}>
                <RefreshCw className="mr-1.5 h-4 w-4" />
                Retry
              </Button>
              <Button variant="ghost" size="sm" onClick={onCancel}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Completion state - completedRef로 관리되므로 이 분기는 실제로 도달하지 않음
  // (onComplete 호출 후 모달이 닫히기 때문)
  if (!isGenerating && !error && generatedNodes.length > 0) {
    return (
      <div className={cn('rounded-lg border border-success-200 bg-success-50 p-6 dark:border-success-800 dark:bg-success-950', className)}>
        <div className="flex items-start gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-success-100 dark:bg-success-900">
            <CheckCircle2 className="h-5 w-5 text-success-600 dark:text-success-400" />
          </div>
          <div className="flex-1">
            <h3 className="font-medium text-success-900 dark:text-success-100">
              {t('generation.generationComplete')}
            </h3>
            <p className="mt-1 text-sm text-success-700 dark:text-success-300">
              {t('generation.createdNodesAndEdges', { nodeCount: generatedNodes.length, edgeCount: generatedEdges.length })}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Progress state - 스피너 + 현재 단계 텍스트 + 노드 카운터
  return (
    <div className={cn('rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-6', className)}>
      {/* Header with spinner */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <ThinkingAnimation />
          <div>
            <h3 className="font-medium text-[var(--color-text-primary)]">
              Generating Canvas
            </h3>
            <p className="text-sm text-[var(--color-text-secondary)]">
              {currentStep || 'Initializing...'}
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={handleCancel}
          disabled={isCancelling}
          title="Cancel generation"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Real-time stats - 프로그레스 바 대신 노드/엣지 카운터 */}
      <div className="mt-4 flex items-center gap-4">
        <div className="flex items-center gap-2 rounded-md bg-[var(--color-hover)] px-3 py-2">
          <span className="text-lg font-semibold text-[var(--color-text-primary)]">
            {generatedNodes.length}
          </span>
          <span className="text-xs text-[var(--color-text-tertiary)]">
            {generatedNodes.length === 1 ? 'node' : 'nodes'} created
          </span>
        </div>
        <div className="flex items-center gap-2 rounded-md bg-[var(--color-hover)] px-3 py-2">
          <span className="text-lg font-semibold text-[var(--color-text-primary)]">
            {generatedEdges.length}
          </span>
          <span className="text-xs text-[var(--color-text-tertiary)]">
            {generatedEdges.length === 1 ? 'edge' : 'edges'} created
          </span>
        </div>
      </div>

      {/* Streaming preview (optional) */}
      {generatedNodes.length > 0 && (
        <div className="mt-4">
          <p className="text-xs text-[var(--color-text-tertiary)]">Latest nodes</p>
          <div className="mt-1.5 max-h-32 overflow-hidden rounded-md bg-[var(--color-hover)] p-3">
            <div className="flex flex-wrap gap-1.5">
              {generatedNodes.slice(-8).map((node) => (
                <span
                  key={node.id}
                  className="rounded bg-[var(--color-surface)] px-2 py-0.5 text-xs text-[var(--color-text-secondary)]"
                >
                  {node.data?.text || node.data?.label || node.type}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Cancel button */}
      <div className="mt-4 flex justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={handleCancel}
          disabled={isCancelling}
        >
          {isCancelling ? (
            <>
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              Cancelling...
            </>
          ) : (
            'Cancel Generation'
          )}
        </Button>
      </div>
    </div>
  );
}

/**
 * Thinking animation component
 */
function ThinkingAnimation() {
  return (
    <div className="relative flex h-10 w-10 items-center justify-center">
      {/* Pulsing background */}
      <div className="absolute inset-0 animate-ping rounded-full bg-primary-400 opacity-20" />
      {/* Spinning border */}
      <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-primary-500" />
      {/* Center icon */}
      <div className="relative flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-primary-500 to-accent-500">
        <Loader2 className="h-4 w-4 animate-spin text-white" />
      </div>
    </div>
  );
}

/**
 * Inline progress indicator for toolbar
 * 스피너 + 현재 단계 + 노드 카운트 표시
 */
interface GenerationProgressInlineProps {
  step: string;
  nodeCount: number;
  onCancel: () => void;
}

export function GenerationProgressInline({
  step,
  nodeCount,
  onCancel,
}: GenerationProgressInlineProps) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2">
      <Loader2 className="h-4 w-4 animate-spin text-primary-500" />
      <div className="flex-1">
        <span className="text-xs text-[var(--color-text-secondary)]">{step}</span>
        {nodeCount > 0 && (
          <span className="ml-2 text-xs font-medium text-[var(--color-text-primary)]">
            {nodeCount} {nodeCount === 1 ? 'node' : 'nodes'}
          </span>
        )}
      </div>
      <Button variant="ghost" size="icon-sm" onClick={onCancel}>
        <X className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
