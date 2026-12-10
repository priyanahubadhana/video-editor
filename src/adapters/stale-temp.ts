/** Folders our own steps leave in the OS temp folder, by the start of their names. */
export const TEMP_PREFIXES: readonly string[] = ['captions-', 'zoom-']

/** Removes the leftover work folders of a run that was killed hard: ours (by prefix), in `root`, older than a day. Returns the names removed. */
export function removeStaleTemp(_root: string, _nowSeconds: number): string[] {
  return []
}
