import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { STTService } from '../stt.service';
import { CanvasSTTProvider } from '../providers/canvas-stt.provider';
import { WhisperProvider } from '../providers/whisper.provider';
import { OpenAIWhisperProvider } from '../providers/openai-whisper.provider';

function setup(settings: Record<string, string> = {}) {
  const make = (name: string) => ({
    name,
    transcribe: jest.fn().mockResolvedValue({ text: 'synthetic', segments: [], language: 'ko', duration: 1 }),
    isAvailable: jest.fn().mockResolvedValue(true),
  });
  const canvas = make('canvas-stt');
  const whisper = make('faster-whisper');
  const apiWhisper = make('openai-whisper');
  const config = new ConfigService(settings);
  const service = new STTService(
    canvas as unknown as CanvasSTTProvider,
    whisper as unknown as WhisperProvider,
    apiWhisper as unknown as OpenAIWhisperProvider,
    config,
  );
  return { service, canvas, whisper, apiWhisper };
}

const audio = Buffer.from('synthetic audio fixture');
const localWhisper = { STT_BACKEND_PROVIDER: 'faster-whisper', WHISPER_API_URL: 'http://stt.example.invalid' };

describe('STT service operator egress', () => {
  it('fails before calling a provider if selection is missing even with an endpoint', async () => {
    const { service, canvas, whisper, apiWhisper } = setup({ WHISPER_API_URL: 'http://stt.example.invalid' });
    await expect(service.transcribe(audio)).rejects.toBeInstanceOf(ServiceUnavailableException);
    for (const provider of [canvas, whisper, apiWhisper]) expect(provider.transcribe).not.toHaveBeenCalled();
  });

  it('rejects unsupported provider names', async () => {
    const { service } = setup({ STT_BACKEND_PROVIDER: 'google-stt' });
    await expect(service.transcribe(audio)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('does not inherit an AI model key for compatible Whisper', async () => {
    const { service, apiWhisper } = setup({
      STT_BACKEND_PROVIDER: 'openai-whisper',
      STT_WHISPER_BASE_URL: 'http://stt.example.invalid/v1',
      OPENAI_API_KEY: 'fixture-key-unused',
    });
    await expect(service.transcribe(audio)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(apiWhisper.transcribe).not.toHaveBeenCalled();
  });

  it('routes only to the operator selected provider and forwards the language', async () => {
    const { service, whisper, apiWhisper } = setup(localWhisper);
    await expect(service.transcribe(audio, 'ja')).resolves.toMatchObject({ provider: 'faster-whisper' });
    expect(whisper.transcribe).toHaveBeenCalledWith(audio, 'ja');
    expect(apiWhisper.transcribe).not.toHaveBeenCalled();
  });

  it('ignores browser hints attempting to select a different outbound service', async () => {
    const { service, whisper, apiWhisper } = setup(localWhisper);
    await service.transcribeWithHint('openai-whisper', audio);
    expect(whisper.transcribe).toHaveBeenCalledTimes(1);
    expect(apiWhisper.transcribe).not.toHaveBeenCalled();
  });

  it('does not try another provider after a failure even with the old fallback flag present', async () => {
    const { service, whisper, canvas, apiWhisper } = setup({
      ...localWhisper, STT_FALLBACK_ORDER: 'faster-whisper,openai-whisper,canvas-stt',
    });
    whisper.transcribe.mockRejectedValueOnce(new Error('Fixture failure'));
    await expect(service.transcribe(audio)).rejects.toThrow('Fixture failure');
    expect(canvas.transcribe).not.toHaveBeenCalled();
    expect(apiWhisper.transcribe).not.toHaveBeenCalled();
  });

  it('rejects explicit calls for an unselected provider', async () => {
    const { service, canvas } = setup(localWhisper);
    await expect(service.transcribeWith('canvas-stt', audio)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(canvas.transcribe).not.toHaveBeenCalled();
  });

  it('accepts the whisper alias only when faster-whisper is selected', async () => {
    const { service, whisper } = setup(localWhisper);
    await service.transcribeWith('whisper', audio);
    expect(whisper.transcribe).toHaveBeenCalledTimes(1);
  });

  it('health checks only the configured provider', async () => {
    const { service, canvas, apiWhisper } = setup(localWhisper);
    await expect(service.healthCheck()).resolves.toEqual({ 'faster-whisper': true });
    expect(canvas.isAvailable).not.toHaveBeenCalled();
    expect(apiWhisper.isAvailable).not.toHaveBeenCalled();
  });

  it('does not probe any provider if configuration is absent', async () => {
    const { service, whisper } = setup();
    await expect(service.healthCheck()).resolves.toEqual({});
    expect(whisper.isAvailable).not.toHaveBeenCalled();
  });
});
