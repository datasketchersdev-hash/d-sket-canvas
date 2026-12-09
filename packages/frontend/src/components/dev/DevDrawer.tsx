/**
 * DevDrawer — 관리자 테스트 UI 드로어 (#1277)
 *
 * Cmd+Shift+D (mac) / Ctrl+Shift+D (win)으로 토글.
 * NODE_ENV !== 'production' 게이트로 프로덕션 번들에서 tree-shake.
 *
 * 기능:
 * - 트랜스크립트 입력 / fixture 드롭다운 로드
 * - 프롬프트 입력 + AI 로직 라디오 (Generate / 미팅 / Assistant)
 * - 실행 버튼 → GraphIR JSON 결과 패널
 * - '골든 승인' → localStorage에 golden data 저장
 * - '어색해' → POST /internal/bug-capture (stub)
 */

import { memo } from 'react';
import ReactDOM from 'react-dom';
import { Button } from '@d-sket/design-system';
import { useDevDrawer, type AiLogicMode } from '@/hooks/useDevDrawer';
import {
  Play,
  X,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ChevronDown,
} from 'lucide-react';

// ─── AI Logic modes ──────────────────────────────────────

const AI_MODES: Array<{ value: AiLogicMode; label: string }> = [
  { value: 'generate', label: 'Generate' },
  { value: 'meeting', label: 'Meeting' },
  { value: 'assistant', label: 'Assistant' },
];

// ─── Component ───────────────────────────────────────────

export const DevDrawer = memo(function DevDrawer() {
  const vm = useDevDrawer();

  if (!vm.isOpen) return null;

  const drawer = (
    <div className="fixed inset-0 z-[9999] flex justify-end">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/20"
        onClick={vm.close}
      />

      {/* Drawer panel */}
      <div className="relative z-10 flex h-full w-[420px] max-w-[90vw] flex-col bg-white shadow-2xl dark:bg-zinc-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
          <div className="flex items-center gap-2">
            <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900 dark:text-amber-200">
              DEV
            </span>
            <span className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
              Test Drawer
            </span>
          </div>
          <button
            onClick={vm.close}
            className="rounded p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4 text-zinc-500" />
          </button>
        </div>

        {/* Body — scrollable */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {/* Fixture dropdown */}
          <fieldset>
            <label className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Fixture
            </label>
            <div className="relative">
              <select
                value={vm.selectedFixtureId}
                onChange={(e) => {
                  const id = e.target.value;
                  vm.setSelectedFixtureId(id);
                  if (id) vm.loadFixtureTranscript(id);
                }}
                disabled={vm.fixturesLoading}
                className="w-full appearance-none rounded-md border border-zinc-300 bg-white px-3 py-2 pr-8 text-sm text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
              >
                <option value="">
                  {vm.fixturesLoading ? 'Loading fixtures...' : '-- Select fixture --'}
                </option>
                {vm.fixtures.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.diagramType})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            </div>
          </fieldset>

          {/* AI Logic Radio */}
          <fieldset>
            <label className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
              AI Logic
            </label>
            <div className="flex gap-1 rounded-md border border-zinc-200 p-1 dark:border-zinc-700">
              {AI_MODES.map((mode) => (
                <button
                  key={mode.value}
                  type="button"
                  aria-pressed={vm.aiLogicMode === mode.value}
                  onClick={() => vm.setAiLogicMode(mode.value)}
                  className={`flex-1 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                    vm.aiLogicMode === mode.value
                      ? 'bg-[var(--color-button-primary)] text-[color:var(--color-button-primary-foreground)]'
                      : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </fieldset>

          {/* Transcript input (visible in meeting mode or always) */}
          <fieldset>
            <label className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Transcript
            </label>
            <textarea
              value={vm.transcript}
              onChange={(e) => vm.setTranscript(e.target.value)}
              placeholder="Fixture에서 로드하거나 직접 입력..."
              rows={6}
              className="w-full resize-y rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-mono text-zinc-700 placeholder:text-zinc-400 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
            />
          </fieldset>

          {/* Prompt input */}
          <fieldset>
            <label className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Prompt
            </label>
            <textarea
              value={vm.prompt}
              onChange={(e) => vm.setPrompt(e.target.value)}
              placeholder="AI에게 보낼 프롬프트..."
              rows={3}
              className="w-full resize-y rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-700 placeholder:text-zinc-400 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
            />
          </fieldset>

          {/* Execute button */}
          <Button
            onClick={vm.handleExecute}
            disabled={!vm.canExecute}
            className="w-full"
          >
            {vm.isExecuting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Executing...
              </>
            ) : (
              <>
                <Play className="mr-2 h-4 w-4" />
                Execute
              </>
            )}
          </Button>

          {/* Result panel */}
          {(vm.result.graphIR || vm.result.error) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Result
                </span>
                {vm.result.elapsed !== null && (
                  <span className="text-xs text-zinc-400">
                    {vm.result.elapsed}ms
                  </span>
                )}
              </div>

              {vm.result.error ? (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 dark:border-red-800 dark:bg-red-900/20">
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {vm.result.error}
                  </p>
                </div>
              ) : (
                <pre className="max-h-[300px] overflow-auto rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs font-mono text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                  {JSON.stringify(vm.result.graphIR, null, 2)}
                </pre>
              )}

              {/* Action buttons */}
              <div className="flex gap-2">
                <Button
                  onClick={vm.handleGoldenApprove}
                  disabled={!vm.result.graphIR}
                  className="flex-1"
                  variant="outline"
                >
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-green-600" />
                  <span className="text-xs">Golden Approve</span>
                </Button>
                <Button
                  onClick={vm.handleReportAwkward}
                  className="flex-1"
                  variant="outline"
                >
                  <AlertTriangle className="mr-1.5 h-3.5 w-3.5 text-amber-500" />
                  <span className="text-xs">Awkward</span>
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-zinc-200 px-4 py-2 dark:border-zinc-700">
          <p className="text-[10px] text-zinc-400">
            Cmd+Shift+D to toggle | DEV only
          </p>
        </div>
      </div>
    </div>
  );

  return ReactDOM.createPortal(drawer, document.body);
});

/**
 * DevDrawerGate — production에서 tree-shake되는 래퍼.
 * __DEV_DRAWER__가 false면 null 반환 → Vite define + terser dead code elimination.
 */
export function DevDrawerGate() {
  if (!__DEV_DRAWER__) return null;
  return <DevDrawer />;
}
