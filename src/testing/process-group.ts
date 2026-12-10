/** Sends a signal to a child started with `detached: true` and to everything it started (its process group). On Windows, which has no groups, only to the child. */
export function signalGroup(pid: number | undefined, signal: NodeJS.Signals): void {
  if (pid === undefined) return
  try { process.kill(process.platform === 'win32' ? pid : -pid, signal) } catch { /* already gone: the good case */ }
}
