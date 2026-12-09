import '@/__tests__/i18nForTests';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { TranscriptView } from '../TranscriptView';
import type { TranscriptEntry } from '@/hooks/mvvm/useMeetingStateVM';

vi.mock('@/hooks/mvvm/useMeetingStateVM', () => ({
  useMeetingStateVM: () => ({ transcripts: [], interimText: '' }),
}));

const first: TranscriptEntry = { id: 'first', text: '첫 발화', startMs: 0, endMs: 100, isFinal: true };

it('keeps transcript autoscroll inside its own overflow container', () => {
  const { rerender } = render(<TranscriptView transcripts={[first]} />);
  const container = screen.getByText(first.text).closest('[aria-relevant="additions"]');
  if (!container) throw new Error('Expected a transcript scroll container');
  const scrollTo = vi.fn();
  Object.defineProperties(container, {
    scrollHeight: { value: 360 },
    clientHeight: { value: 180 },
    scrollTo: { value: scrollTo },
  });

  rerender(<TranscriptView transcripts={[first, { ...first, id: 'second', text: '두 번째 발화' }]} />);

  expect(scrollTo).toHaveBeenCalledWith({ top: 360, behavior: 'smooth' });
});
