/**
 * Meeting start defaults, per-meeting language selection, and start behavior.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import koMeeting from '@/locales/ko/meeting.json';
import enMeeting from '@/locales/en/meeting.json';
import jaMeeting from '@/locales/ja/meeting.json';
import { ApiError } from '@/lib/api/client';

// --- Mocks ---

const sttSupport = vi.hoisted(() => ({
  canvas: true,
  canvasReason: undefined as string | undefined,
  whisper: true,
  whisperReason: undefined as string | undefined,
  webSpeech: true,
  webSpeechReason: undefined as string | undefined,
}));

const uiLocale = vi.hoisted(() => ({ language: 'ko', resolvedLanguage: 'ko' as string | undefined }));
const betaState = vi.hoisted(() => ({ enabled: false }));

vi.mock('@/lib/api/constants', () => ({ API_BASE_URL: 'http://localhost:4000/api/v1' }));

vi.mock('@/hooks/useBetaStatus', () => ({
  useBetaStatus: () => ({ data: { enabled: betaState.enabled }, isLoading: false }),
}));

vi.mock('@/hooks/useSttConfig', () => ({
  useSttConfig: vi.fn(() => ({
    data: {
      wsUrl: 'wss://test.example.com/ws/stt',
      provider: 'canvas-stt-ws',
      fallbackProviders: [],
      chunkSeconds: 0,
      restFallbackEnabled: true,
    },
    isLoading: false,
    error: null,
  })),
}));

vi.mock('@/lib/stt/canvas-stt-ws-provider', () => ({
  CanvasSTTWebSocketProvider: vi.fn().mockImplementation(() => ({
    isSupported: sttSupport.canvas,
    unsupportedReason: sttSupport.canvasReason,
    stop: vi.fn(),
  })),
}));

vi.mock('@/lib/stt/whisper-provider', () => ({
  WhisperSTTProvider: vi.fn().mockImplementation(() => ({
    isSupported: sttSupport.whisper,
    unsupportedReason: sttSupport.whisperReason,
    checkHealth: vi.fn().mockResolvedValue(true),
    stop: vi.fn(),
  })),
}));

vi.mock('@/lib/stt/web-speech-provider', () => ({
  WebSpeechProvider: vi.fn().mockImplementation(() => ({
    isSupported: sttSupport.webSpeech,
    unsupportedReason: sttSupport.webSpeechReason,
    stop: vi.fn(),
  })),
}));

vi.mock('@/lib/utils', () => ({
  cn: (...classes: (string | undefined | null | false)[]) => classes.filter(Boolean).join(' '),
}));

vi.mock('react-i18next', async (loadActual) => {
  const messages: Record<string, string> = {
    'startDialog.title': '회의 시작',
    'startDialog.close': '닫기',
    'startDialog.titleLabel': '회의 제목',
    'startDialog.optionsLabel': '기능 설정',
    'startDialog.transcript.label': '전사본 저장',
    'startDialog.transcript.description': '회의 내용을 텍스트로 기록합니다',
    'startDialog.mindmap.label': 'AI 결정트리 자동 정리',
    'startDialog.mindmap.description': '회의 내용을 안건, 논점, 결정, 액션으로 정리합니다',
    'startDialog.summary.label': 'AI 요약 생성',
    'startDialog.summary.creditBadge': '+5 크레딧',
    'startDialog.summary.description': '회의 종료 후 AI가 핵심 내용을 요약합니다',
    'startDialog.creditNotice': '세션 시작 시 5크레딧이 차감됩니다.',
    'startDialog.creditNoticeZero': '세션 시작 시 크레딧이 차감되지 않습니다.',
    'meetingDialog.insufficientCredits': '크레딧이 부족합니다.',
    'startDialog.quickStart': '빠른 시작',
    'startDialog.quickStartTemplates.sprint': '주간 스프린트',
    'startDialog.quickStartTemplates.brainstorm': '브레인스토밍',
    'startDialog.quickStartTemplates.review': '리뷰 미팅',
    'startDialog.starting': '회의 시작 준비',
    'startDialog.voiceEnhancement.label': '음성강화모드',
    'startDialog.voiceEnhancement.ready': '준비완료',
    'startDialog.voiceEnhancement.checking': '연결 확인 중',
    'startDialog.voiceEnhancement.connected': '연결 완료',
    'startDialog.voiceEnhancement.reconnecting': '재연결 중',
    'startDialog.voiceEnhancement.unhealthy': '연결 확인 필요',
    'startDialog.focusMode.buttonEnable': 'focus 모드 켜기',
    'startDialog.focusMode.buttonDisable': 'focus 모드 끄기',
    'startDialog.focusMode.enabledDesc': '노드가 생성될 때마다 캔버스를 해당 노드로 포커스합니다.',
    'startDialog.focusMode.disabledDesc': '노드 생성 시 포커싱은 비활성화됩니다.',
    'sttIndicator.label': '음성강화모드',
    'sttIndicator.connecting': '연결 중',
    'sttIndicator.connected': '연결됨',
    'sttIndicator.reconnecting': '재연결 중',
    'sttIndicator.disconnected': '연결 끊김',
    'sttIndicator.tooltip.readyDesc': '회의를 시작하면 음성 인식이 자동으로 연결됩니다.',
    'sttIndicator.tooltip.connectingDesc': '음성 인식 서버에 연결 중입니다...',
    'sttIndicator.tooltip.connectedDesc': '실시간 음성 인식이 정상 동작 중입니다.',
    'sttIndicator.tooltip.reconnectingDesc': '연결이 불안정하여 재연결을 시도 중입니다.',
    'sttIndicator.tooltip.disconnectedDesc': '음성 인식 서버와 연결이 끊겼습니다. 자동 재연결을 시도합니다.',
    'startDialog.titlePrefix': '회의',
  };
  const actual = await loadActual<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => {
      const language = (uiLocale.resolvedLanguage ?? uiLocale.language).split('-')[0];
      const strings = language === 'ko' ? koMeeting : language === 'ja' ? jaMeeting : enMeeting;
      const translations = {
        ...messages,
        'startDialog.languageLabel': strings.startDialog.languageLabel,
        'startDialog.languageOptions.ko': strings.startDialog.languageOptions.ko,
        'startDialog.languageOptions.en': strings.startDialog.languageOptions.en,
        'startDialog.alreadyActive': strings.startDialog.alreadyActive,
        'startDialog.startError': strings.startDialog.startError,
        'startDialog.startPermission': strings.startDialog.startPermission,
        'startDialog.betaMinutesExhausted': strings.startDialog.betaMinutesExhausted,
        'startDialog.betaMeetingActive': strings.startDialog.betaMeetingActive,
        'startDialog.betaLiveCapacity': strings.startDialog.betaLiveCapacity,
        'startDialog.betaMeetingLimit': strings.startDialog.betaMeetingLimit,
      };
      return { i18n: uiLocale, t: (key: string) => (translations as Record<string, string>)[key] ?? key };
    },
  };
});

vi.mock('@/components/ui/Button', () => ({
  Button: ({ children, onClick, disabled, ...props }: React.ComponentProps<'button'>) => (
    <button onClick={onClick} disabled={disabled} {...props}>{children}</button>
  ),
}));

vi.mock('@/components/ui/Label', () => ({
  Label: ({ children, ...props }: React.ComponentProps<'label'>) => (
    <label {...props}>{children}</label>
  ),
}));

// Suppress fetch noise in test output
beforeEach(() => {
  vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
});

import { MeetingStartDialog } from '../MeetingStartDialog';
import { destroyAll } from '@/lib/stt';
import { useSettingsStore, type SpeechLanguage } from '@/store/settingsStore';

if (typeof globalThis.MediaRecorder === 'undefined') {
  class MockMediaRecorder {
    start() {}
    stop() {}
    pause() {}
    resume() {}
    static isTypeSupported() { return false; }
  }

  // @ts-expect-error test shim
  globalThis.MediaRecorder = MockMediaRecorder as unknown as typeof MediaRecorder;
}

const defaultProps = {
  isOpen: true,
  onClose: vi.fn(),
  onStart: vi.fn(),
};

function setPreferredSpeechLanguage(speechLanguage: SpeechLanguage) {
  useSettingsStore.setState((state) => ({ settings: { ...state.settings, speechLanguage } }));
}

describe('MeetingStartDialog — #95 fixes', () => {
  beforeEach(() => {
    destroyAll();
    uiLocale.language = 'ko';
    uiLocale.resolvedLanguage = 'ko';
    betaState.enabled = false;
    sttSupport.canvas = true;
    sttSupport.canvasReason = undefined;
    sttSupport.whisper = true;
    sttSupport.whisperReason = undefined;
    sttSupport.webSpeech = true;
    sttSupport.webSpeechReason = undefined;
  });

  describe('beta transcription access', () => {
    it('allows meeting start with no legacy balance and hides legacy fees in beta', async () => {
      betaState.enabled = true;
      const onStart = vi.fn();
      render(<MeetingStartDialog {...defaultProps} onStart={onStart} />);

      expect(screen.queryByText('크레딧이 부족합니다.')).not.toBeInTheDocument();
      expect(screen.queryByText('+5 크레딧')).not.toBeInTheDocument();
      expect(screen.queryByText('세션 시작 시 5크레딧이 차감됩니다.')).not.toBeInTheDocument();
      const start = screen.getByTestId('meeting-start-btn');
      expect(start).toBeEnabled();
      fireEvent.click(start);

      await waitFor(() => expect(onStart).toHaveBeenCalledTimes(1));
    });

    it('keeps legacy balance checks and notices with beta disabled', () => {
      render(<MeetingStartDialog {...defaultProps} />);

      expect(screen.getByText('크레딧이 부족합니다.')).toBeInTheDocument();
      expect(screen.getByText('+5 크레딧')).toBeInTheDocument();
      expect(screen.getByText('세션 시작 시 5크레딧이 차감됩니다.')).toBeInTheDocument();
      expect(screen.getByTestId('meeting-start-btn')).toBeDisabled();
    });
  });

  describe('meeting speech language', () => {
    const originalSettings = useSettingsStore.getState().settings;
    afterEach(() => useSettingsStore.setState({ settings: originalSettings }));

    it('submits the selected language for this meeting and resets to the saved preference on reopen', async () => {
      setPreferredSpeechLanguage('en');
      const onStart = vi.fn();
      const props = { ...defaultProps, onStart, onClose: vi.fn(), summaryDisabled: true };
      const { rerender } = render(<MeetingStartDialog {...props} />);
      const select = screen.getByRole('combobox', { name: '회의 음성 언어' });
      expect(select).toHaveValue('en');

      fireEvent.change(select, { target: { value: 'ko' } });
      fireEvent.click(screen.getByTestId('meeting-start-btn'));
      await waitFor(() => expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ language: 'ko' })));
      expect(useSettingsStore.getState().settings.speechLanguage).toBe('en');

      rerender(<MeetingStartDialog {...props} isOpen={false} />);
      rerender(<MeetingStartDialog {...props} />);
      expect(screen.getByRole('combobox', { name: '회의 음성 언어' })).toHaveValue('en');
    });

    it.each([
      ['ko-KR', '회의 음성 언어', '한국어', '영어', 'ko'],
      ['en-US', 'Meeting speech language', 'Korean', 'English', 'en'],
      ['ja', '会議の音声言語', '韓国語', '英語', 'en'],
    ])('offers only Korean and English for the %s UI', (language, label, korean, english, expected) => {
      setPreferredSpeechLanguage('ja');
      uiLocale.language = language;
      uiLocale.resolvedLanguage = undefined;
      render(<MeetingStartDialog {...defaultProps} />);

      expect(screen.getByRole('combobox', { name: label })).toHaveValue(expected);
      expect(screen.getByRole('option', { name: korean })).toHaveValue('ko');
      expect(screen.getByRole('option', { name: english })).toHaveValue('en');
      expect(screen.getAllByRole('option')).toHaveLength(2);
    });
  });

  describe('dialog content scroll', () => {
    it('dialog content has max-h-[90dvh] and overflow-y-auto', () => {
      render(<MeetingStartDialog {...defaultProps} />);
      // Radix Dialog.Content renders via a Portal into document.body
      const contentEl = document.body.querySelector('[class*="max-h-"]');
      expect(contentEl).not.toBeNull();
      expect(contentEl!.className).toContain('max-h-[90dvh]');
      expect(contentEl!.className).toContain('overflow-y-auto');
    });
  });

  describe('STT provider selection removal', () => {
    it('does not render provider radios in the start dialog', () => {
      render(<MeetingStartDialog {...defaultProps} />);

      expect(document.body.querySelector('input[name="sttProvider"]')).toBeNull();
      expect(screen.queryByText('Canvas STT')).not.toBeInTheDocument();
      expect(screen.queryByText('Whisper')).not.toBeInTheDocument();
      expect(screen.queryByText('WebSpeech')).not.toBeInTheDocument();
    });

    it('starts without exposing an sttProvider override in the payload', async () => {
      const onStart = vi.fn();
      const onClose = vi.fn();
      render(
        <MeetingStartDialog
          {...defaultProps}
          onStart={onStart}
          onClose={onClose}
          summaryDisabled
          sttConnectionState="disconnected"
        />,
      );

      fireEvent.click(screen.getByTestId('meeting-start-btn'));

      await waitFor(() => expect(onStart).toHaveBeenCalledTimes(1));
      expect(onStart.mock.calls[0]?.[0]).not.toHaveProperty('sttProvider');
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it.each([
      [400, 'Canvas already has an ongoing meeting session.', koMeeting.startDialog.alreadyActive],
      [409, 'Conflict', koMeeting.startDialog.alreadyActive],
      [403, 'Forbidden', koMeeting.startDialog.startPermission],
      [503, 'Service unavailable', koMeeting.startDialog.startError],
    ])('keeps the start dialog open and explains a %s failure', async (status, message, expectedText) => {
      const onStart = vi.fn().mockRejectedValue(new ApiError(message, status));
      const onClose = vi.fn();
      render(<MeetingStartDialog {...defaultProps} onStart={onStart} onClose={onClose} summaryDisabled />);

      const button = screen.getByTestId('meeting-start-btn');
      fireEvent.click(button);

      expect(await screen.findByRole('alert')).toHaveTextContent(expectedText);
      expect(button).toBeEnabled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it.each([
      [403, 'BETA_MINUTES_EXHAUSTED', koMeeting.startDialog.betaMinutesExhausted],
      [409, 'BETA_MEETING_ACTIVE', koMeeting.startDialog.betaMeetingActive],
      [409, 'BETA_LIVE_CAPACITY', koMeeting.startDialog.betaLiveCapacity],
      [400, 'BETA_MEETING_LIMIT', koMeeting.startDialog.betaMeetingLimit],
    ])('shows the beta quota explanation for %s %s', async (status, code, expectedText) => {
      const onStart = vi.fn().mockRejectedValue(new ApiError('quota error', status, code));
      const onClose = vi.fn();
      render(<MeetingStartDialog {...defaultProps} onStart={onStart} onClose={onClose} summaryDisabled />);

      fireEvent.click(screen.getByTestId('meeting-start-btn'));

      expect(await screen.findByRole('alert')).toHaveTextContent(expectedText);
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  it('starts the live agenda automatically without a legacy diagram option', async () => {
    const onStart = vi.fn();
    render(<MeetingStartDialog {...defaultProps} onStart={onStart} summaryDisabled />);

    expect(screen.queryByRole('checkbox', { name: /AI 결정트리 자동 정리/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('meeting-start-btn'));
    await waitFor(() => expect(onStart).toHaveBeenCalledWith(expect.objectContaining({
      agendaMode: true,
      mindmapMode: false,
    })));
  });

  describe('STT unsupported messaging', () => {
    it('shows the best provider unsupported reason and disables transcript when no provider works', () => {
      sttSupport.canvas = false;
      sttSupport.canvasReason = 'AudioWorklet이 지원되지 않는 브라우저입니다.';
      sttSupport.whisper = false;
      sttSupport.whisperReason = 'Whisper STT 서버에 연결할 수 없습니다.';
      sttSupport.webSpeech = false;
      sttSupport.webSpeechReason = '브라우저 음성 인식이 지원되지 않습니다.';

      render(<MeetingStartDialog {...defaultProps} />);

      expect(screen.getByText('브라우저 음성 인식이 지원되지 않습니다.')).toBeInTheDocument();
      expect(screen.getByText('브라우저 음성 인식이 지원되지 않습니다.').closest('div')).not.toBeNull();
      expect(document.body.querySelector('input[type="checkbox"][disabled]')).not.toBeNull();
    });

    it('does not show an unsupported warning when canvas-stt is available', () => {
      render(<MeetingStartDialog {...defaultProps} />);

      expect(screen.queryByText('브라우저 음성 인식이 지원되지 않습니다.')).not.toBeInTheDocument();
      expect(document.body.querySelector('input[type="checkbox"][disabled]')).toBeNull();
    });
  });

  describe('STT status indicator', () => {
    it('shows current STT connection status in the dialog', () => {
      render(<MeetingStartDialog {...defaultProps} sttConnectionState="connected" />);

      const sttStatus = screen.getByRole('status', {
        name: /음성강화모드.*연결됨/,
      });
      expect(sttStatus).toBeInTheDocument();
    });
  });
});
