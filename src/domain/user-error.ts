/** The one error the owner is meant to read: 1 = bad input, 2 = a tool failed or is missing. Anything else is caught at the top of the CLI and explained there. */
export class UserError extends Error {
  readonly exitCode: 1 | 2
  /** Raw tool output for the log; never shown to the owner. */
  readonly details: string
  constructor(message: string, exitCode: 1 | 2, details = '') { super(message); this.exitCode = exitCode; this.details = details }
}
