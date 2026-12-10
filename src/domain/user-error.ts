/** The one error the owner is meant to read: 1 = bad input, 2 = a tool failed or is missing. Anything else is caught at the top and explained by explainFailure. */
export class UserError extends Error {
  readonly exitCode: 1 | 2
  constructor(message: string, exitCode: 1 | 2) { super(message); this.exitCode = exitCode }
}

/** What to print and which exit code to use for any error that reaches the top of the program. No stack traces. */
export function explainFailure(error: unknown): { readonly message: string; readonly exitCode: 1 | 2 } {
  if (error instanceof UserError) return { message: error.message, exitCode: error.exitCode }
  if (error instanceof Error && 'code' in error && error.code === 'EACCES') {
    const where = 'path' in error && typeof error.path === 'string' ? error.path : 'that location'
    return { message: `Permission denied: ${where}. Pick another --out folder or fix its permissions.`, exitCode: 1 }
  }
  return { message: `Something went wrong: ${error instanceof Error ? error.message : String(error)}`, exitCode: 2 }
}
