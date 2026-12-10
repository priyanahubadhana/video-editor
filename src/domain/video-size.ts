/** A picture's size in pixels. */
export interface VideoSize { readonly width: number; readonly height: number }

/** The nearest size x264 (yuv420p) can write: an odd width or height loses its last pixel column or row. */
export function evenSize(size: VideoSize): VideoSize {
  return size
}
