import { TRIMMED_NOTE } from '../../domain/video-size.ts'
import type { CutResult } from './cut-command.ts'

/** The one line the owner reads after a cut: lengths, percent removed, style and noise floor. */
export function formatCutSummary({ list, nothingToCut, trimmed }: CutResult): string {
  const removed = ((list.sourceSeconds - list.outputSeconds) / list.sourceSeconds) * 100
  const note = nothingToCut ? ' - nothing to cut, re-encoded copy written' : ''
  return `${list.sourceSeconds.toFixed(2)} s -> ${list.outputSeconds.toFixed(2)} s (${removed.toFixed(0)}% removed), style ${list.style}, noise floor ${list.noiseDb} dB${note}${trimmed === true ? `, ${TRIMMED_NOTE}` : ''}`
}
