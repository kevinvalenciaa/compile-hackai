import { useState } from 'react'

/**
 * True when any value differs from the last render, and on the first render. Use it
 * to adjust state while rendering, where an effect would show the old state first.
 */
export function useHasChanged(values: readonly unknown[]): boolean {
  const [seen, setSeen] = useState<readonly unknown[] | null>(null)
  const hasChanged =
    seen === null || values.some((value, i) => !Object.is(value, seen[i]))

  if (hasChanged) setSeen(values)
  return hasChanged
}
