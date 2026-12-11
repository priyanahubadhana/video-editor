import type { Ffmpeg } from '../adapters/ffmpeg.ts'
import type { Transcriber } from '../adapters/whisper.ts'
import type { OutputFolder } from '../adapters/output-folder.ts'
import type { MeasureCache } from '../adapters/measure-cache.ts'
import type { FaceFinder } from '../adapters/face-finder.ts'
import type { CutoutMaker } from '../adapters/cutout.ts'
import { UserError } from '../domain/user-error.ts'

/** Everything a step may touch, handed in by the CLI so tests hand in fakes. */
export interface StepEnv {
  readonly ffmpeg: Ffmpeg
  readonly outputFolder: (dir: string) => OutputFolder
  /** Listens to speech; only steps that need words use it. */
  readonly transcriber: Transcriber
  /** Aborting stops the step's work and gives back anything it claimed. */
  readonly signal?: AbortSignal
  /** Says one line to the owner while the step runs (a composed step tells each of its steps' progress this way). */
  readonly log?: (line: string) => void
  /** Keeps each video's measures between runs, so learn picks up where a stopped run was; absent: nothing is kept. */
  readonly measureCache?: MeasureCache
  /** Finds faces in a video; only the thumbnail step uses it (absent: that step cannot run). */
  readonly faceFinder?: FaceFinder
  /** Cuts the person out of a frame; only the thumbnail step uses it (absent: that step cannot run). */
  readonly cutoutMaker?: CutoutMaker
  /** Called with (done, total) as the step's long work goes on. */
  readonly onProgress?: (done: number, total: number) => void
}

/**
 * The work of one step, apart from reading the owner's words: from an input video and the step's options, make the step's files.
 * The `edit` command runs a list of stages, each on the video the one before made.
 */
export interface Stage<Options, Result extends { readonly videoPath: string }> {
  /** The step's name, as `edit` tells it ("Step 2 of 3: zoom"). */
  readonly name: string
  run(video: string, options: Options, env: StepEnv): Promise<Result>
  /** The line the standalone command prints. */
  format(result: Result): string
  /** The line `edit` prints when the stage is done. */
  report(result: Result): string
}

/** The `--flag value` pairs of one command, by flag name. */
export type FlagValues = ReadonlyMap<string, string>

/**
 * One pipeline step: the flags it accepts, how its words become checked arguments, what it does, and how its result is told to the owner.
 * A step lives in its own folder under src/steps/ and is added to the table in src/steps/index.ts with one line.
 */
export interface Step<Args extends { readonly outDir: string }, Result> {
  /** One usage line, built when asked so it reflects the data (for example the style ids). */
  usage(): string
  /** How many plain words (before the flags) the step takes. */
  readonly positionals: number
  /** The flags it accepts, each with what to say when its value is missing. */
  flags(): Readonly<Record<string, string>>
  /** The switches it accepts (flags with no value after them, read as present or not), each with what it does. */
  switches?(): Readonly<Record<string, string>>
  /** Checks the words; throws a UserError (exit 1) for anything the owner got wrong. */
  parse(positional: readonly string[], flags: FlagValues): Args
  run(args: Args, env: StepEnv): Promise<Result>
  format(result: Result): string
}

/** A step with its argument and result types hidden: all the CLI needs is to read the words and run them. */
export interface Command {
  usage(): string
  /** Throws a UserError (exit 1) when the words are wrong; otherwise returns something ready to run. */
  prepare(words: readonly string[]): PreparedRun
}

export interface PreparedRun {
  readonly outDir: string
  /** Runs the step and returns the text to print. */
  run(env: StepEnv): Promise<string>
}

/** The command table: a new pipeline step is one more entry. */
export type CommandTable = Readonly<Record<string, Command>>

/** Reads the words after the command name against the step's flag table. Pure. */
export function parseStepArgs<Args extends { readonly outDir: string }>(step: Step<Args, unknown>, words: readonly string[]): Args {
  const flagHelp = step.flags()
  const switches = step.switches?.() ?? {}
  const positional: string[] = []
  const flags = new Map<string, string>()
  for (let i = 0; i < words.length; i++) {
    const word = words[i] ?? ''
    if (!word.startsWith('--') && positional.length < step.positionals) { positional.push(word); continue }
    if (Object.hasOwn(switches, word)) {
      // a switch is there or not: it is kept with an empty value
      if (flags.has(word)) throw new UserError(`${word} given twice`, 1)
      flags.set(word, '')
      continue
    }
    if (!Object.hasOwn(flagHelp, word)) {
      throw new UserError(`Unknown option "${word}". Valid flags: ${[...Object.keys(flagHelp), ...Object.keys(switches)].join(', ')}`, 1)
    }
    const value = words[i + 1]
    if (value === undefined || value.startsWith('--')) throw new UserError(flagHelp[word] ?? '', 1)
    if (flags.has(word)) throw new UserError(`${word} given twice`, 1)
    flags.set(word, value)
    i++
  }
  return step.parse(positional, flags)
}

export function command<Args extends { readonly outDir: string }, Result>(step: Step<Args, Result>): Command {
  return {
    usage: () => step.usage(),
    prepare(words) {
      const args = parseStepArgs(step, words)
      return { outDir: args.outDir, run: async (env) => step.format(await step.run(args, env)) }
    },
  }
}
