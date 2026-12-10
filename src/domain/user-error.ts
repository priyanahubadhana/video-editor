/** The one error the owner is meant to read: 1 = bad input, 2 = a tool failed or is missing. Anything else is caught at the top of the CLI and explained there. */
export class UserError extends Error {
  readonly exitCode: 1 | 2
  /** Raw tool output for the log; never shown to the owner. */
  readonly details: string
  constructor(message: string, exitCode: 1 | 2, details = '') { super(message); this.exitCode = exitCode; this.details = details }
}

/** A UserError (exit 2) about this machine, not about the file being read: a tool that is missing or cannot run, a full disk. Going on with the next file would fail the same way. */
export class SetupError extends UserError {
  constructor(message: string, details = '') { super(message, 2, details) }
}

/** What to tell the owner when the disk is full, whoever found it. */
export const DISK_FULL = 'The disk is full (no space left on device). Free some space and run it again.'
