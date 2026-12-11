import { command, type CommandTable } from './step.ts'
import { captionStep } from './caption/caption-step.ts'
import { cutStep } from './cut/cut-step.ts'
import { editStep } from './edit/edit-step.ts'
import { compareStep } from './compare/compare-step.ts'
import { learnStep } from './learn/learn-step.ts'
import { thumbStep } from './thumb/thumb-step.ts'
import { zoomStep } from './zoom/zoom-step.ts'

/** Every step the CLI offers: a new step is one folder under src/steps/ plus one line here. */
export const STEPS: CommandTable = {
  cut: command(cutStep),
  zoom: command(zoomStep),
  caption: command(captionStep),
  edit: command(editStep),
  learn: command(learnStep),
  compare: command(compareStep),
  thumb: command(thumbStep),
}
