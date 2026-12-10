import type { ChildProcess } from 'node:child_process'

/** How long a tool may take to exit after it is asked to stop, before it is killed outright. */
const STOP_GRACE_MS = 5000

/**
 * For a child started with an AbortSignal: Node sends SIGTERM and emits an AbortError at once, but the child still holds its files,
 * so the caller must reject only after it has exited. `handleError` swallows that AbortError (and arms SIGKILL for a child that will not stop);
 * `wasStopped` tells the caller's 'close' handler that the exit was a stop.
 */
export function watchForStop(child: ChildProcess): { handleError(error: Error): boolean; wasStopped(): boolean } {
  let stopped = false
  let hardKill: NodeJS.Timeout | undefined
  child.on('close', () => clearTimeout(hardKill))
  return {
    handleError(error) {
      if (error.name !== 'AbortError') return false
      stopped = true
      hardKill = setTimeout(() => child.kill('SIGKILL'), STOP_GRACE_MS)
      return true
    },
    wasStopped: () => stopped,
  }
}
