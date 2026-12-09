import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function CanvasLocalToast({ children }: { children: ReactNode }) {
  const slot = document.getElementById('canvas-toast-local-slot');
  return slot ? createPortal(children, slot) : <>{children}</>;
}
