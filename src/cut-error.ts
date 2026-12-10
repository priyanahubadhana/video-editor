/** A failure the owner should read about: 1 = bad input, 2 = ffmpeg failed or is missing. */
export class CutError extends Error {
  readonly exitCode: 1 | 2
  constructor(message: string, exitCode: 1 | 2) { super(message); this.exitCode = exitCode }
}
