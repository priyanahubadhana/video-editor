import type { Step } from '../step.ts'
import type { CaptionResult } from '../caption/caption-command.ts'
import type { CutResult } from '../cut/cut-command.ts'
import type { ZoomResult } from '../zoom/zoom-command.ts'

export interface EditArgs {
  readonly clip: string
  readonly outDir: string
}

/** What a finished edit made: each step's result and the one file to hand to the owner. */
export interface EditResult {
  readonly cut: CutResult
  readonly zoom: ZoomResult
  readonly caption: CaptionResult
  readonly editedPath: string
}

export const editStep: Step<EditArgs, EditResult> = {
  positionals: 1,
  usage: () => 'edit <raw clip>',
  flags: () => ({ '--out': '--out needs a folder, for example --out edits' }),
  parse: ([clip], flags) => ({ clip: clip ?? '', outDir: flags.get('--out') ?? 'out' }),
  run: async () => { throw new Error('not built yet') },
  format: ({ editedPath }) => editedPath,
}
