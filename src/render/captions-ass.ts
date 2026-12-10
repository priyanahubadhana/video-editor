import type { CaptionLine } from '../domain/caption-lines.ts'

export interface VideoSize { readonly width: number; readonly height: number }

export function buildAss(_lines: readonly CaptionLine[], _size: VideoSize): string {
  return ''
}
