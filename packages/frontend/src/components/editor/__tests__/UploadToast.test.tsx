import i18n from '@/__tests__/i18nForTests';
import { render, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CanvasLocalToast } from '../CanvasLocalToast';
import { UploadToast } from '../UploadToast';

describe('canvas upload toast', () => {
  it('renders localized upload progress and results in the canvas toast stack', async () => {
    await i18n.changeLanguage('ko');

    const host = render(<div id="canvas-toast-local-slot" data-testid="toast-stack" />);
    const toastStack = within(host.getByTestId('toast-stack'));
    const { rerender } = render(
      <CanvasLocalToast>
        <UploadToast toast={{ status: 'uploading', current: 1, total: 2, progress: 50 }} />
      </CanvasLocalToast>,
    );

    const progress = toastStack.getByRole('progressbar', { name: /2개 중 1번째 파일 업로드 중/ });
    expect(progress).toHaveAttribute('aria-valuenow', '50');

    rerender(
      <CanvasLocalToast>
        <UploadToast toast={{ status: 'complete', current: 2, total: 2, progress: 100 }} />
      </CanvasLocalToast>,
    );

    expect(toastStack.getByRole('status')).toHaveTextContent('2개 파일 업로드 완료');
    expect(toastStack.queryByRole('progressbar')).not.toBeInTheDocument();

    rerender(
      <CanvasLocalToast>
        <UploadToast toast={{ status: 'error', current: 1, total: 2, progress: 50, error: '용량 초과' }} />
      </CanvasLocalToast>,
    );

    expect(toastStack.getByRole('alert')).toHaveTextContent('업로드 실패: 용량 초과');
  });
});
