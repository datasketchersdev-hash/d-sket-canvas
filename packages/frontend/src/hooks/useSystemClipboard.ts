import { useEffect } from 'react';

import type { useReactFlow } from '@xyflow/react';
import type { CanvasNode } from '@/types';

interface UseSystemClipboardOptions {
  addNode: (node: Omit<CanvasNode, 'id'> & { id?: string }) => string;
  screenToFlowPosition: ReturnType<typeof useReactFlow>['screenToFlowPosition'];
}

/**
 * REFACTOR-EDITOR-002: 시스템 클립보드 붙여넣기 이벤트 훅
 * - image/* → file 노드 (base64 인코딩)
 * - text/plain → text 노드
 * - input/textarea/contenteditable 포커스 시 무시
 */
export function useSystemClipboard({ addNode, screenToFlowPosition }: UseSystemClipboardOptions): void {
  useEffect(() => {
    const handleSystemPaste = (event: ClipboardEvent) => {
      // Skip if focused in an input/textarea/contenteditable
      const target = event.target as HTMLElement;
      const tagName = target.tagName?.toLowerCase();
      if (
        tagName === 'input' ||
        tagName === 'textarea' ||
        target.isContentEditable ||
        target.closest('[contenteditable="true"]') !== null
      ) {
        return;
      }

      const clipboardData = event.clipboardData;
      if (!clipboardData) return;

      const viewportCenter = screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      });

      // image/png (or any image/*) → file node with base64
      const imageItem = Array.from(clipboardData.items).find((item) =>
        item.type.startsWith('image/'),
      );
      if (imageItem) {
        event.preventDefault();
        const file = imageItem.getAsFile();
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const base64 = reader.result as string;
          addNode({
            type: 'file',
            position: viewportCenter,
            data: { type: 'file', file: base64, label: file.name || 'pasted-image.png' },
            width: 240,
            height: 160,
            style: { width: 240, height: 160 },
          });
        };
        reader.readAsDataURL(file);
        return;
      }

      // text/plain → text node
      const text = clipboardData.getData('text/plain');
      if (text && text.trim()) {
        event.preventDefault();
        addNode({
          type: 'text',
          position: viewportCenter,
          data: { type: 'text', text: text.trim() },
          width: 200,
          height: 100,
          style: { width: 200, height: 100 },
        });
      }
    };

    document.addEventListener('paste', handleSystemPaste);
    return () => document.removeEventListener('paste', handleSystemPaste);
  }, [addNode, screenToFlowPosition]);
}
