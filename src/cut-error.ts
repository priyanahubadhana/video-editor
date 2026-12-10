/** A failure the owner should read about: 1 = bad input, 2 = ffmpeg failed or is missing. */
export class CutError extends Error {
  readonly exitCode: 1 | 2
  constructor(message: string, exitCode: 1 | 2) { super(message); this.exitCode = exitCode }
}

/** What to print and which exit code to use for any error that reaches the top of the program. No stack traces. */
export function explainFailure(_error: unknown): { readonly message: string; readonly exitCode: 1 | 2 } {
  return { message: '', exitCode: 2 }
}
