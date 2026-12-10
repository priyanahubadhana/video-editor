import { CALM_STYLE, NORMAL_STYLE, PUNCHY_STYLE, type CutNumbers, type Style } from '../../domain/style.ts'

/** The cut numbers of one style, with `style`, the id of the style they came from (saved in the cut list). */
export interface CutSettings extends CutNumbers {
  readonly style: string
}

/** The cut settings a style calls for. */
export const cutSettingsOf = (style: Style): CutSettings => ({ style: style.id, ...style.cut })

export const CALM_SETTINGS: CutSettings = cutSettingsOf(CALM_STYLE)
export const NORMAL_SETTINGS: CutSettings = cutSettingsOf(NORMAL_STYLE)
export const PUNCHY_SETTINGS: CutSettings = cutSettingsOf(PUNCHY_STYLE)
