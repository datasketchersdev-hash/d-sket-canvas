/**
 * useMeetingRecorder
 * MediaRecorder API 기반 회의 녹음 훅
 * - webm/opus 우선 사용
 * - 종료 시 녹음을 업로드(가능 시 presigned URL 업로드 + commit)
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { meetingRecordingApi } from '@/lib/api/meeting';
import { ApiError } from '@/lib/api/client';
import { logger } from '@/lib/logger';
import { toast } from '@/hooks/mvvm/useToastVM';

const RECORDING_TOAST_TITLE = '녹음';

export type RecorderStatus = 'idle' | 'recording' | 'uploading' | 'done' | 'error';

export interface UseMeetingRecorderResult {
  status: RecorderStatus;
  isRecording: boolean;
  error: string | null;
  startRecording: () => Promise<void>;
  /** Stop recording and wait for upload to complete (or fail). */
  stopRecording: () => Promise<void>;
}

export function useMeetingRecorder(sessionId: string | undefined): UseMeetingRecorderResult {
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const stopInFlightRef = useRef<Promise<void> | null>(null);

  const stopMediaTracks = useCallback(() => {
    if (!streamRef.current) return;
    for (const track of streamRef.current.getTracks()) {
      if (track.readyState !== 'ended') {
        track.stop();
      }
    }
    streamRef.current = null;
  }, []);

  const isDirectUploadError = (error: unknown): boolean => {
    if (error instanceof ApiError) {
      return error.status === 400;
    }

    return (
      error instanceof Error &&
      ['직접 업로드를 사용할 수 없습니다.', '직접 업로드가 지원되지 않습니다.'].some(text =>
        error.message.includes(text),
      )
    );
  };

  const uploadBlob = useCallback(
    async (blob: Blob, recorderMime: string): Promise<void> => {
      if (!sessionId) {
        throw new Error('세션 ID가 없습니다.');
      }

      const mimeType = (recorderMime || blob.type || 'audio/webm').trim();

      try {
        const { uploadUrl, objectKey } = await meetingRecordingApi.getRecordingUploadUrl(
          sessionId,
          mimeType,
        );

        const putRes = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': mimeType,
          },
          body: blob,
        });
        if (!putRes.ok) {
          throw new Error(`녹음 업로드 요청 실패 (${putRes.status})`);
        }

        await meetingRecordingApi.commitRecordingUpload(sessionId, {
          objectKey,
          mimeType,
          sizeBytes: blob.size,
        });
        return;
      } catch (err) {
        if (!isDirectUploadError(err)) {
          logger.error('Direct recording upload failed:', err);
          throw err;
        }

        logger.info('Direct recording upload is unavailable, fallback to multipart upload path.');
      }

      await meetingRecordingApi.uploadRecording(sessionId, blob);
    },
    [sessionId],
  );

  const stopRecording = useCallback((): Promise<void> => {
    if (stopInFlightRef.current) return stopInFlightRef.current;

    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      stopMediaTracks();
      mediaRecorderRef.current = null;
      return Promise.resolve();
    }

    const stopPromise = new Promise<void>((resolve) => {
      const originalOnstop = recorder.onstop;
      const originalOnerror = recorder.onerror;
      const originalOndataavailable = recorder.ondataavailable;
      let settled = false;

      const finalize = () => {
        if (settled) return;
        settled = true;
        recorder.onstop = originalOnstop;
        recorder.onerror = originalOnerror;
        recorder.ondataavailable = originalOndataavailable;
        mediaRecorderRef.current = null;
        stopMediaTracks();
        resolve();
      };

      recorder.onstop = async (ev) => {
        try {
          if (originalOnstop) await (originalOnstop as (ev: Event) => Promise<void>)(ev);
        } catch (e) {
          logger.error('Recording onstop handler failed:', e);
          const msg = '녹음 업로드에 실패했습니다.';
          setError(msg);
          setStatus('error');
          toast.error(RECORDING_TOAST_TITLE, msg);
          finalize();
          return;
        }
        finalize();
      };

      recorder.onerror = () => {
        logger.error('MediaRecorder error occurred');
        const msg = '녹음 인식 중 오류가 발생했습니다.';
        setError(msg);
        setStatus('error');
        toast.error(RECORDING_TOAST_TITLE, msg);
        if (originalOnerror) {
          logger.debug('Original recorder onerror preserved for future runs');
        }
        finalize();
      };

      try {
        recorder.stop();
      } catch (err) {
        logger.error('Failed to stop recorder:', err);
        const msg = '녹음 중지에 실패했습니다.';
        setError(msg);
        setStatus('error');
        toast.error(RECORDING_TOAST_TITLE, msg);
        finalize();
      }
    });

    stopInFlightRef.current = stopPromise.finally(() => {
      stopInFlightRef.current = null;
    });
    return stopInFlightRef.current;
  }, [stopMediaTracks]);

  const startRecording = useCallback(async () => {
    if (!sessionId) {
      const msg = '세션 ID가 없습니다.';
      setError(msg);
      setStatus('error');
      toast.error(RECORDING_TOAST_TITLE, msg);
      return;
    }

    setError(null);
    chunksRef.current = [];

    // 마이크 접근 권한 요청
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
    } catch {
      const msg = '마이크 접근 권한이 필요합니다.';
      setError(msg);
      setStatus('error');
      toast.error(RECORDING_TOAST_TITLE, msg);
      return;
    }

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : '';

    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };

    recorder.onstop = async () => {
      const finalMimeType = recorder.mimeType || 'audio/webm';
      const blob = new Blob(chunksRef.current, { type: finalMimeType });
      chunksRef.current = [];

      setStatus('uploading');
      try {
        await uploadBlob(blob, finalMimeType);
        setStatus('done');
      } catch (err) {
        logger.error('Recording upload failed:', err);
        const msg = '녹음 업로드에 실패했습니다.';
        setError(msg);
        setStatus('error');
        toast.error(RECORDING_TOAST_TITLE, msg);
      }
    };

    // 1초 단위로 청크 수집
    recorder.start(1000);
    setStatus('recording');
  }, [sessionId, uploadBlob]);

  // #444: Cleanup on unmount — stop active recording and release mic stream
  useEffect(() => {
    return () => {
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        // Detach handlers before stopping to skip upload path on unmount.
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.stop();
      }
      stopMediaTracks();
      mediaRecorderRef.current = null;
    };
  }, [stopMediaTracks]);

  return {
    status,
    isRecording: status === 'recording',
    error,
    startRecording,
    stopRecording,
  };
}
