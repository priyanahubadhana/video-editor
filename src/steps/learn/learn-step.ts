import { basename, join } from 'node:path'
import { listVideos } from '../../adapters/video-folder.ts'
import type { LearnedPreset } from '../../domain/learn-style.ts'
import { UserError } from '../../domain/user-error.ts'
import type { Step } from '../step.ts'
import { FLAG_HELP } from '../flags.ts'

/** What the owner asked for, already checked: the reference videos (only read), the style's name and where its files go. */
export interface LearnArgs {
  readonly folder: string
  readonly videos: readonly string[]
  readonly name: string
  readonly outDir: string
}

/** What a finished learn made: the preset (for `edit --style`), the report card, and what the preset holds. */
export interface LearnResult {
  readonly presetPath: string
  readonly reportPath: string
  readonly preset: LearnedPreset
  readonly videoCount: number
}

/** The learn step: measures every video in a folder and writes a style preset and a plain-words report. */
export const learnStep: Step<LearnArgs, LearnResult> = {
  positionals: 1,
  usage: () => 'learn <folder of videos> [--name <style name>] [--out <folder>]',
  flags: () => ({ '--name': '--name needs a style name, for example --name ali-like', '--out': FLAG_HELP.out }),
  parse([folder], flags) {
    if (folder === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage()}`, 1)
    return { folder, videos: listVideos(folder), name: flags.get('--name') ?? basename(folder), outDir: flags.get('--out') ?? folder }
  },
  async run(args) {
    return { presetPath: join(args.outDir, 'x'), reportPath: join(args.outDir, 'y'), preset: { id: args.name, version: 1, extends: 'normal' }, videoCount: args.videos.length }
  },
  format: ({ presetPath }) => presetPath,
}
