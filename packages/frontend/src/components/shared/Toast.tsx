/**
 * Toast Container — design-system의 Radix Toast primitive를 토스트 큐(useToastStore)와
 * 연결하는 브릿지. Provider/Viewport를 항상 마운트해 Radix 컨텍스트를 유지한다.
 *
 * 큐 항목별 자동 해제(duration)는 Radix Toast.Root가 처리한다.
 */

import { Toast, ToastProvider, ToastViewport } from '@d-sket/design-system';
import { useTranslation } from 'react-i18next';
import { useMatch } from 'react-router-dom';
import { useToastVM } from '@/hooks/mvvm/useToastVM';
import { Z_INDEX } from '@/lib/constants/z-index';

export function ToastContainer() {
  const { toasts, removeToast } = useToastVM();
  const { t } = useTranslation('common');
  const isCanvas = Boolean(useMatch('/canvas/:canvasId'));
  const position = isCanvas
    ? 'left-1/2 -translate-x-1/2 [--toast-offset:5rem] md:[--toast-offset:6rem]'
    : 'right-3 [--toast-offset:1rem] sm:right-4';

  return (
    <ToastProvider swipeDirection="right" label={t('notification.title')}>
      {toasts.map((toast) => (
        <Toast
          key={toast.id}
          open
          onOpenChange={(open) => {
            if (!open) removeToast(toast.id);
          }}
          variant={toast.type}
          title={toast.title}
          message={toast.message}
          duration={toast.duration}
          action={toast.action}
          closeLabel={t('close')}
        />
      ))}
      <div
        data-toast-position={isCanvas ? 'canvas' : 'page'}
        className={`pointer-events-none fixed bottom-[calc(var(--toast-offset)+env(safe-area-inset-bottom,0px))] w-[calc(100%-1.5rem)] max-w-sm sm:w-[calc(100%-2rem)] ${position}`}
        style={{ zIndex: Z_INDEX.dropdown }}
      >
        <div className="-m-2 flex max-h-[calc(100dvh-var(--toast-offset)-env(safe-area-inset-bottom,0px)-env(safe-area-inset-top,0px))] flex-col gap-2 overflow-y-auto overscroll-contain p-2">
          {isCanvas && (
            <div id="canvas-toast-local-slot" className="flex shrink-0 flex-col gap-2 empty:hidden" />
          )}
          <ToastViewport
            inFlow
            label={`${t('notification.title')} ({hotkey})`}
            className="shrink-0 empty:hidden"
          />
        </div>
      </div>
    </ToastProvider>
  );
}

export default ToastContainer;
