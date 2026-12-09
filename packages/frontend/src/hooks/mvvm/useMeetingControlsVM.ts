/**
 * MeetingControls ViewModel
 *
 * Meeting session 컨트롤 패널의 상태/핸들러를 흡수.
 * View(MeetingControls)는 이 VM 외 store/recorder를 import하지 않는다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { useMeetingRecorder } from '@/hooks/useMeetingRecorder';
import {
  useMeetingStore,
  useMeetingStatus,
  useMeetingElapsedSeconds,
  useMeetingInterimText,
  useMeetingAudioStatusText,
  useMeetingTitle,
  useMeetingCreditsUsed,
  useMeetingTranscripts,
} from '@/store/meetingStore';

export interface UseMeetingControlsVMOptions {
  sessionId?: string;
  onPause?: () => void;
  onResume?: () => void;
  onEnd?: () => void | Promise<void>;
}

export interface UseMeetingControlsVMResult {
  // 메타
  title: string;
  elapsedSeconds: number;
  creditsUsed: number;
  interimText: string;
  audioStatusText: string;
  latestTranscriptText: string;
  // 상태
  isActive: boolean;
  isPaused: boolean;
  isRecording: boolean;
  isUploading: boolean;
  isEnding: boolean;
  dotVisible: boolean;
  // 핸들러
  handlePause: () => void;
  handleResume: () => void;
  handleEnd: () => Promise<void>;
  toggleRecording: () => void;
}

export function useMeetingControlsVM({
  sessionId,
  onPause,
  onResume,
  onEnd,
}: UseMeetingControlsVMOptions): UseMeetingControlsVMResult {
  // 스토어
  const status = useMeetingStatus();
  const elapsedSeconds = useMeetingElapsedSeconds();
  const interimText = useMeetingInterimText();
  const audioStatusText = useMeetingAudioStatusText();
  const title = useMeetingTitle();
  const creditsUsed = useMeetingCreditsUsed();
  const transcripts = useMeetingTranscripts();
  const pauseMeeting = useMeetingStore((state) => state.pauseMeeting);
  const resumeMeeting = useMeetingStore((state) => state.resumeMeeting);
  const endMeeting = useMeetingStore((state) => state.endMeeting);

  // 녹음
  const { isRecording, status: recStatus, startRecording, stopRecording } = useMeetingRecorder(sessionId);
  const isUploading = recStatus === 'uploading';
  const isStoppingRef = useRef(false);
  const [isEnding, setIsEnding] = useState(false);

  // 파생 상태
  const isActive = status === 'active';
  const isPaused = status === 'paused';
  const latestTranscriptText = transcripts[transcripts.length - 1]?.text?.trim() ?? '';

  // 핸들러
  const handlePause = useCallback(() => {
    pauseMeeting();
    onPause?.();
  }, [pauseMeeting, onPause]);

  const handleResume = useCallback(() => {
    resumeMeeting();
    onResume?.();
  }, [resumeMeeting, onResume]);

  const handleEnd = useCallback(async () => {
    if (isStoppingRef.current) return;

    isStoppingRef.current = true;
    setIsEnding(true);
    try {
      await stopRecording();
      if (onEnd) await onEnd();
      else endMeeting();
    } finally {
      isStoppingRef.current = false;
      setIsEnding(false);
    }
  }, [endMeeting, onEnd, stopRecording]);

  const toggleRecording = useCallback(() => {
    if (isRecording) void stopRecording();
    else void startRecording();
  }, [isRecording, startRecording, stopRecording]);

  // 미팅이 종료되면 녹음기록도 즉시 정지하여 마이크 스트림을 즉시 해제
  // (웹소켓 요약 이벤트로 세션이 끝나는 경우도 포함).
  useEffect(() => {
    if (status === 'ended' || status === 'idle') {
      void stopRecording();
    }
  }, [status, stopRecording]);

  // 녹음 인디케이터 점멸
  const [dotVisible, setDotVisible] = useState(true);
  useEffect(() => {
    if (!isActive) {
      setDotVisible(true);
      return;
    }
    const interval = setInterval(() => setDotVisible((v) => !v), 800);
    return () => clearInterval(interval);
  }, [isActive]);

  return {
    title,
    elapsedSeconds,
    creditsUsed,
    interimText,
    audioStatusText,
    latestTranscriptText,
    isActive,
    isPaused,
    isRecording,
    isUploading,
    isEnding,
    dotVisible,
    handlePause,
    handleResume,
    handleEnd,
    toggleRecording,
  };
}
