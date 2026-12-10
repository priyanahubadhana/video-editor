import { describe, expect, it } from 'vitest'
import { parseArgs } from '../parse-args.ts'
import { fakeFfmpeg, fakeOutputFolder, fakeTranscriber } from '../testing/fakes.ts'
import { command, type CommandTable, type Step } from './step.ts'

/** A step that exists only in this test: everything it needs is in this file, plus the one table line below. */
interface EchoArgs { readonly text: string; readonly outDir: string }
const echoStep: Step<EchoArgs, { readonly said: string }> = {
  positionals: 1,
  usage: () => 'echo <text> [--out <folder>]',
  flags: () => ({ '--out': '--out needs a folder' }),
  parse: ([text = ''], flags) => ({ text, outDir: flags.get('--out') ?? 'out' }),
  async run({ text, outDir }, env) {
    const claim = env.outputFolder(outDir).claim('echo', 'echo')
    claim.commit({ text })
    return { said: text }
  },
  format: ({ said }) => `echo: ${said}`,
}
const TABLE: CommandTable = { echo: command(echoStep) }

describe('a step added with one table line', () => {
  it('is parsed, run and told to the owner by the CLI dispatch alone, needing nothing outside its own definition', async () => {
    const output = fakeOutputFolder<{ text: string }>()
    const touched: string[] = []
    const ffmpeg = fakeFfmpeg({ probe: () => { touched.push('ffmpeg'); return { seconds: 0, fps: 25 } } })

    const prepared = parseArgs(TABLE, ['echo', 'hello', '--out', 'edits'])
    const printed = await prepared.run({ ffmpeg, outputFolder: (dir) => { touched.push(dir); return output }, transcriber: fakeTranscriber([]) })

    expect(printed).toBe('echo: hello')
    expect(prepared.outDir).toBe('edits')
    expect(output.saved).toEqual([{ text: 'hello' }])
    expect(touched).toEqual(['edits'])
  })

  it('shows its usage line in the command list, and the step flag table rejects what it does not know', () => {
    expect(() => parseArgs(TABLE, ['nope'])).toThrow('  echo <text> [--out <folder>]')
    expect(() => parseArgs(TABLE, ['echo', 'hi', '--loud', 'yes'])).toThrow('Valid flags: --out')
  })
})
