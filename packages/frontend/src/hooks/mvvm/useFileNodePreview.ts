/**
 * useFileNodePreview — ViewModel for TextPreview in FileNodePreview (#1230)
 *
 * Extracts file text content fetching (useState + useEffect) from TextPreview.
 */
import { useState, useEffect } from 'react';

export function useFileNodePreview(fileUrl: string) {
  const [content, setContent] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(fileUrl)
      .then((r) => r.text())
      .then((text) => {
        if (!cancelled) setContent(text.slice(0, 500));
      })
      .catch(() => {
        if (!cancelled) setContent(null);
      });
    return () => {
      cancelled = true;
    };
  }, [fileUrl]);

  return { content };
}
