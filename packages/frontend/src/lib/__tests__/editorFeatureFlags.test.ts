import { describe, expect, it } from 'vitest';

import { shouldShowEditorAiAssistant } from '@/lib/editorFeatureFlags';

describe('shouldShowEditorAiAssistant', () => {
  it('hides the editor AI assistant in production builds', () => {
    expect(shouldShowEditorAiAssistant({ isGuestMode: false, env: { DEV: false } })).toBe(false);
  });

  it('hides the editor AI assistant for guest canvases', () => {
    expect(shouldShowEditorAiAssistant({ isGuestMode: true, env: { DEV: true } })).toBe(false);
  });

  it('keeps the editor AI assistant available during local development for implementation work', () => {
    expect(shouldShowEditorAiAssistant({ isGuestMode: false, env: { DEV: true } })).toBe(true);
  });
});
