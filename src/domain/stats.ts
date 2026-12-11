/** The middle value (the mean of the two middle ones for an even count); undefined for none. The one median of the program. */
export function median(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

/** Two decimals: what a preset needs, and what a person reads. */
export const round = (value: number): number => Math.round(value * 100) / 100

/** `value` kept from `low` to `high`. */
export const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))
