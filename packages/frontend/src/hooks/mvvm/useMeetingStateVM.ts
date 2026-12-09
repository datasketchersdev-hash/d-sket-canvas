import {
  useMeetingStore,
  useMeetingStatus,
  useMeetingTranscripts,
  useMeetingElapsedSeconds,
  useIsMeetingActive,
  useMeetingInterimText,
  useMeetingTitle,
  useMeetingCreditsUsed,
  useMeetingSummary,
  useMeetingStructuringCount,
  useIsMeetingPanelOpen,
} from '@/store/meetingStore';

export function useMeetingPanelControls() {
  const isPanelOpen = useIsMeetingPanelOpen();
  const togglePanel = useMeetingStore((state) => state.togglePanel);
  return { isPanelOpen, togglePanel };
}

/**
 * useMeetingStateVM — meetingStore wrapper for cross-component meeting state
 * (Plan-10 Phase 3 / GitLab #1308 Phase-5).
 *
 * 컴포넌트별 VM(useMeetingPanelVM 등)이 이미 있는 영역과 분리해
 * TranscriptView/MeetingCreditIndicator 등이 직접 store에 접근하던 부분을 wrap.
 *
 * 타입 import만 필요한 곳(TranscriptTab, SummaryTab)은 본 wrapper에서 hook을 re-export하지 않고
 * `typeof useMeetingTranscripts` / `typeof useMeetingSummary`로 사용 가능하도록 hook도 export.
 */
export function useMeetingStateVM() {
  const status = useMeetingStatus();
  const transcripts = useMeetingTranscripts();
  const elapsedSeconds = useMeetingElapsedSeconds();
  const isActive = useIsMeetingActive();
  const interimText = useMeetingInterimText();
  const title = useMeetingTitle();
  const creditsUsed = useMeetingCreditsUsed();
  const summary = useMeetingSummary();
  const structuringCount = useMeetingStructuringCount();
  const isPanelOpen = useIsMeetingPanelOpen();
  const startingCreditsUsed = useMeetingStore((s) => s.startingCreditsUsed);

  return {
    status,
    transcripts,
    elapsedSeconds,
    isActive,
    interimText,
    title,
    creditsUsed,
    summary,
    structuringCount,
    isPanelOpen,
    startingCreditsUsed,
  };
}

export {
  useMeetingTranscripts,
  useMeetingSummary,
  useMeetingCreditsUsed,
  useMeetingStore,
};

export type { TranscriptEntry } from '@/store/meetingStore';
