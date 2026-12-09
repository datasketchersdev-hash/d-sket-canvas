const MAX_SILENT_PCM16_SAMPLE = 2;

/** Recognise only a complete RIFF/WAVE container with essentially zero linear PCM samples. */
export function isSilentPcm16Wav(audio: Buffer): boolean {
  if (audio.length < 44 || audio.toString('latin1', 0, 4) !== 'RIFF'
    || audio.toString('latin1', 8, 12) !== 'WAVE' || audio.readUInt32LE(4) + 8 !== audio.length) {
    return false;
  }

  let blockAlign = 0;
  let samplesStart = 0;
  let samplesEnd = 0;
  for (let offset = 12; offset < audio.length;) {
    if (offset + 8 > audio.length) return false;
    const name = audio.toString('latin1', offset, offset + 4);
    const size = audio.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + size;
    offset = end + (size % 2);
    if (offset > audio.length) return false;

    if (name === 'fmt ') {
      if (blockAlign || (size !== 16 && size !== 18) || audio.readUInt16LE(start) !== 1
        || audio.readUInt16LE(start + 14) !== 16 || (size === 18 && audio.readUInt16LE(start + 16) !== 0)) {
        return false;
      }
      const channels = audio.readUInt16LE(start + 2);
      const sampleRate = audio.readUInt32LE(start + 4);
      const byteRate = audio.readUInt32LE(start + 8);
      blockAlign = audio.readUInt16LE(start + 12);
      if (!channels || !sampleRate || blockAlign !== channels * 2 || byteRate !== sampleRate * blockAlign) {
        return false;
      }
    } else if (name === 'data') {
      if (!blockAlign || samplesStart || !size || size % blockAlign !== 0) return false;
      samplesStart = start;
      samplesEnd = end;
    }
  }

  if (!samplesStart) return false;
  for (let offset = samplesStart; offset < samplesEnd; offset += 2) {
    if (Math.abs(audio.readInt16LE(offset)) > MAX_SILENT_PCM16_SAMPLE) return false;
  }
  return true;
}
