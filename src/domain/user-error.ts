/** The one error the owner is meant to read: 1 = bad input, 2 = a tool failed or is missing. Anything else is caught at the top of the CLI and explained there. */
export class UserError extends Error {
  readonly exitCode: 1 | 2
  constructor(message: string, exitCode: 1 | 2) { super(message); this.exitCode = exitCode }
}
