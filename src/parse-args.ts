import { UserError } from './domain/user-error.ts'
import type { CommandTable, PreparedRun } from './steps/step.ts'

/** Looks the command up in the table and lets it read its own words. Pure: throws a UserError (exit 1) for anything the owner got wrong. */
export function parseArgs(table: CommandTable, argv: readonly string[]): PreparedRun {
  const [name, ...rest] = argv
  const found = name === undefined || !Object.hasOwn(table, name) ? undefined : table[name]
  if (found === undefined) {
    throw new UserError(`Usage: node src/cli.ts <command> ...\nCommands:\n${Object.values(table).map((entry) => `  ${entry.usage()}`).join('\n')}`, 1)
  }
  return found.prepare(rest)
}
