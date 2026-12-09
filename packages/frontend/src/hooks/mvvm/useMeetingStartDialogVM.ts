/**
 * MeetingStartDialog ViewModel
 *
 * 미팅 시작 다이얼로그의 모든 상태/효과/스토어 결합을 흡수.
 * - 3 store (aiStore.fetchBalance, aiStore.creditBalance, settingsStore.speechLanguage)
 * - 제목과 전사, 요약 설정
 * - dialog 열림 시 폼 리셋 + 잔액 새로고침
 * - STT 자동 선택 가능 여부
 */
import { useEffect, useState } from 'react';

import { useCreditBalance, useAIStore } from '@/store/aiStore';
import { useSettingsStore } from '@/store/settingsStore';
import { getProvider, getBestProviderType } from '@/lib/stt';
import { useSttConfig } from '@/hooks/useSttConfig';
import { useBetaStatus } from '@/hooks/useBetaStatus';
import { useUser } from '@/store/authStore';

export const MEETING_SPEECH_LANGUAGES = ['ko', 'en'] as const;
type MeetingSpeechLanguage = (typeof MEETING_SPEECH_LANGUAGES)[number];

function isMeetingSpeechLanguage(value: string | undefined): value is MeetingSpeechLanguage {
  return value === 'ko' || value === 'en';
}

function getTodayTitle(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} 회의`;
}

export interface UseMeetingStartDialogVMOptions {
  isOpen: boolean;
  uiLanguage?: string;
}

export interface UseMeetingStartDialogVMResult {
  // 입력 상태
  title: string;
  setTitle: (v: string) => void;
  transcriptEnabled: boolean;
  setTranscriptEnabled: (v: boolean) => void;
  summaryEnabled: boolean;
  setSummaryEnabled: (v: boolean) => void;
  // STT 상태
  sttSupported: boolean;
  sttUnsupportedReason: string | undefined;
  sttConfigLoading: boolean;
  sttConfigError: Error | null;
  // 메타
  speechLanguage: MeetingSpeechLanguage;
  selectSpeechLanguage: (value: string) => void;
  creditBalance: number | null;
  betaEnabled: boolean;
  betaStatusLoading: boolean;
  todayTitlePlaceholder: string;
  // 빌더
  buildStartPayload: () => {
    title: string;
    language: MeetingSpeechLanguage;
    transcriptEnabled: boolean;
    summaryEnabled: boolean;
    agendaMode: boolean;
    mindmapMode: boolean;
    focusMode: boolean;
  };
}

export function useMeetingStartDialogVM({
  isOpen,
  uiLanguage,
}: UseMeetingStartDialogVMOptions): UseMeetingStartDialogVMResult {
  const creditBalance = useCreditBalance();
  const { fetchBalance } = useAIStore();
  const preferredSpeechLanguage = useSettingsStore((state) => state.settings.speechLanguage);
  const { data: sttConfig, isLoading: sttConfigLoading, error: sttConfigError } = useSttConfig();
  const accountId = useUser()?.id;
  const { data: betaStatus, isLoading: betaStatusLoading } = useBetaStatus(accountId, isOpen);
  const betaEnabled = betaStatus?.enabled === true;

  const [title, setTitle] = useState('');
  const [transcriptEnabled, setTranscriptEnabled] = useState(true);
  const [summaryEnabled, setSummaryEnabled] = useState(true);
  const [speechLanguageOverride, setSpeechLanguageOverride] = useState<MeetingSpeechLanguage | null>(null);
  const uiLanguageCode = uiLanguage?.toLowerCase().split('-')[0];
  const fallbackSpeechLanguage = uiLanguageCode === 'ko' ? 'ko' : 'en';
  const defaultSpeechLanguage = isMeetingSpeechLanguage(preferredSpeechLanguage)
    ? preferredSpeechLanguage
    : fallbackSpeechLanguage;
  const speechLanguage = speechLanguageOverride ?? defaultSpeechLanguage;

  const selectSpeechLanguage = (value: string) => {
    if (isMeetingSpeechLanguage(value)) setSpeechLanguageOverride(value);
  };

  useEffect(() => {
    if (!isOpen) setSpeechLanguageOverride(null);
  }, [isOpen]);

  // #34: 시작 UI에서는 엔진을 고르지 않고, 세션 시작 시 최선의 provider를 자동 선택한다.
  // Guard: sttConfig may not be loaded yet (e.g. on first render before query resolves).
  const selectedProviderInstance = sttConfig
    ? getProvider(getBestProviderType(sttConfig), sttConfig)
    : null;
  const sttSupported = selectedProviderInstance?.isSupported ?? false;
  const sttUnsupportedReason = selectedProviderInstance?.unsupportedReason;

  useEffect(() => {
    if (isOpen && !betaStatusLoading && !betaEnabled) void fetchBalance();
  }, [isOpen, betaStatusLoading, betaEnabled, fetchBalance]);

  // Reset form when dialog opens
  useEffect(() => {
    if (!isOpen) return;
    setTitle(getTodayTitle());
    setSummaryEnabled(true);

    // Auto-select best STT provider: canvas-stt-ws → whisper → webspeech
    if (!sttConfig) return;
    const defaultProvider = getBestProviderType(sttConfig);
    setTranscriptEnabled(getProvider(defaultProvider, sttConfig).isSupported);
  }, [isOpen, sttConfig]);

  const buildStartPayload = () => ({
    title: title.trim() || getTodayTitle(),
    language: speechLanguage,
    transcriptEnabled,
    summaryEnabled,
    agendaMode: transcriptEnabled,
    mindmapMode: false,
    focusMode: false,
  });

  return {
    title,
    setTitle,
    transcriptEnabled,
    setTranscriptEnabled,
    summaryEnabled,
    setSummaryEnabled,
    sttSupported,
    sttUnsupportedReason,
    sttConfigLoading,
    sttConfigError: (sttConfigError as Error | null) ?? null,
    speechLanguage,
    selectSpeechLanguage,
    creditBalance: creditBalance ?? null,
    betaEnabled,
    betaStatusLoading,
    todayTitlePlaceholder: getTodayTitle(),
    buildStartPayload,
  };
}
