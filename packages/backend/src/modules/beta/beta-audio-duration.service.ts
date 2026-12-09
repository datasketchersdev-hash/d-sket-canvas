import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'node:child_process';

const SAMPLE_RATE = 16_000;
const BYTES_PER_SECOND = SAMPLE_RATE * 2;
const MAX_DURATION_MS = 30_000;

@Injectable()
export class BetaAudioDurationService {
  private activeProbes = 0;

  constructor(private readonly config: ConfigService) {}

  async durationMs(audio: Buffer): Promise<number> {
    if (this.activeProbes >= 4) throw new ServiceUnavailableException('Audio inspection is busy. Retry shortly.');
    const container = this.container(audio);
    if (!container) throw new BadRequestException('Unsupported recording format');
    ++this.activeProbes;
    try {
      return await this.decode(audio, container);
    } finally {
      --this.activeProbes;
    }
  }

  private container(audio: Buffer): string | undefined {
    if (audio.length < 12) return;
    const head = audio.toString('ascii', 0, 4);
    if (head === 'RIFF' && audio.toString('ascii', 8, 12) === 'WAVE') return 'wav';
    if (head === 'OggS') return 'ogg';
    if (audio.readUInt32BE(0) === 0x1a45dfa3) return 'matroska';
    if (audio.toString('ascii', 4, 8) === 'ftyp') return 'mov';
    return undefined;
  }

  private decode(input: Buffer, container: string): Promise<number> {
    return new Promise((resolve, reject) => {
      const decoder = spawn(this.config.get<string>('BETA_FFMPEG_PATH') || 'ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-nostdin', '-xerror', '-protocol_whitelist', 'pipe',
        '-f', container, '-threads', '1', '-i', 'pipe:0', '-map', '0:a:0',
        '-ac', '1', '-ar', String(SAMPLE_RATE), '-t', '30.10', '-f', 's16le', 'pipe:1',
      ], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
      let size = 0;
      const timeout = setTimeout(() => decoder.kill(), 4_000);
      decoder.stdin.on('error', () => { /* process exit determines the result */ });
      decoder.stdout.on('data', (chunk: Buffer) => { size += chunk.length; });
      decoder.once('error', () => {
        clearTimeout(timeout);
        reject(new ServiceUnavailableException('Audio inspection is unavailable'));
      });
      decoder.once('close', code => {
        clearTimeout(timeout);
        const durationMs = Math.ceil(size * 1000 / BYTES_PER_SECOND);
        if (code !== 0 || !durationMs || durationMs > MAX_DURATION_MS) {
          reject(new BadRequestException('Invalid audio or chunk exceeds 30 seconds'));
        } else {
          resolve(durationMs);
        }
      });
      decoder.stdin.end(input);
    });
  }
}
