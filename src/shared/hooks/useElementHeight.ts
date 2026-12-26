import { useCallback, useSyncExternalStore, type RefObject } from 'react'

/** An element's rendered height in pixels, or `fallback` until it has one */
export function useElementHeight(
  ref: RefObject<HTMLElement | null>,
  fallback: number
): number {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const observer = new ResizeObserver(onChange)
      if (ref.current) observer.observe(ref.current)
      return () => observer.disconnect()
    },
    [ref]
  )

  return useSyncExternalStore(
    subscribe,
    () => ref.current?.getBoundingClientRect().height || fallback,
    () => fallback
  )
}
