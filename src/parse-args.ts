import { UserError } from './domain/user-error.ts'
import { CUT_STYLES, type CutSettings } from './steps/cut/settings.ts'

/** What the owner asked for, already checked: the CLI only has to run it. */
export interface CutInvocation {
  readonly command: 'cut'
  readonly clip: string
  readonly settings: CutSettings
  readonly outDir: string
}
export type Invocation = CutInvocation

/** The `--flag value` pairs of one command, by flag name. */
type FlagValues = ReadonlyMap<string, string>

/** One command: the flags it accepts (with what to say when a value is missing) and how its arguments become an invocation. */
interface CommandSpec<Result extends Invocation> {
  readonly usage: string
  /** How many plain words (before the flags) the command takes. */
  readonly positionals: number
  readonly flags: Readonly<Record<string, string>>
  build(positional: readonly string[], flags: FlagValues): Result
}

const styleIds = (): string => [...CUT_STYLES.keys()].join(', ')

const cutCommand: CommandSpec<CutInvocation> = {
  positionals: 1,
  usage: 'cut <clip> [--style calm|normal|punchy] [--noise <dB>] [--out <folder>]',
  flags: {
    '--style': `--style needs a style name: ${styleIds()}`,
    '--noise': '--noise needs a number in dB, for example --noise -30',
    '--out': '--out needs a folder, for example --out edits',
  },
  build([clip], flags) {
    if (clip === undefined) throw new UserError(`Usage: node src/cli.ts ${this.usage}`, 1)
    const styleId = flags.get('--style') ?? 'normal'
    const style = CUT_STYLES.get(styleId)
    if (style === undefined) throw new UserError(`Unknown style "${styleId}". Styles: ${styleIds()}`, 1)
    const noiseText = flags.get('--noise')
    const noiseDb = noiseText === undefined ? style.noiseDb : Number(noiseText)
    if (noiseText?.trim() === '' || !Number.isFinite(noiseDb)) throw new UserError(this.flags['--noise'] ?? '', 1)
    const outDir = flags.get('--out') ?? 'out'
    if (outDir === '') throw new UserError(this.flags['--out'] ?? '', 1)
    return { command: 'cut', clip, settings: { ...style, noiseDb }, outDir }
  },
}

/** The command table: a new pipeline step is one more line here. */
const COMMANDS: Readonly<Record<string, CommandSpec<Invocation>>> = { cut: cutCommand }

/** Turns the command-line words into an Invocation. Pure: throws a UserError (exit 1) for anything the owner got wrong. */
export function parseArgs(argv: readonly string[]): Invocation {
  const [name, ...rest] = argv
  const spec = name === undefined || !Object.hasOwn(COMMANDS, name) ? undefined : COMMANDS[name]
  if (spec === undefined) {
    throw new UserError(`Usage: node src/cli.ts <command> ...\nCommands:\n${Object.values(COMMANDS).map((command) => `  ${command.usage}`).join('\n')}`, 1)
  }
  const positional: string[] = []
  const flags = new Map<string, string>()
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i] ?? ''
    if (!word.startsWith('--') && positional.length < spec.positionals) { positional.push(word); continue }
    if (!Object.hasOwn(spec.flags, word)) {
      throw new UserError(`Unknown option "${word}". Valid flags: ${Object.keys(spec.flags).join(', ')}`, 1)
    }
    const value = rest[i + 1]
    if (value === undefined || value.startsWith('--')) throw new UserError(spec.flags[word] ?? '', 1)
    if (flags.has(word)) throw new UserError(`${word} given twice`, 1)
    flags.set(word, value)
    i++
  }
  return spec.build(positional, flags)
}
