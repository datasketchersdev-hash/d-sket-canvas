/**
 * AudioDecodeError — STT 서버가 오디오 파일을 디코딩할 수 없을 때 발생
 *
 * 깨진 webm, 너무 짧은 파일 등 파일 자체 문제로 인한 실패.
 * 다른 STT 프로바이더로 폴백해도 같은 결과이므로 폴백을 스킵하는 데 사용.
 */
export class AudioDecodeError extends Error {
  constructor(
    message: string,
    public readonly detail?: string,
  ) {
    super(message);
    this.name = 'AudioDecodeError';
  }
}
