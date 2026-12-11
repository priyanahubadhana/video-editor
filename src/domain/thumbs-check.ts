import type { Cutout, Rect } from './thumb-layout.ts'

export interface ThumbsCheck { readonly svg: string; readonly width: number; readonly height: number; readonly home: readonly Rect[]; readonly phone: readonly Rect[] }

export function thumbsCheck(_thumbs: readonly Cutout[]): ThumbsCheck {
  return { svg: '', width: 0, height: 0, home: [], phone: [] }
}
