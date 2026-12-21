import { useCallback, useEffect, useRef, useState } from 'react'

import { FILL_EVENT } from './fill-events'

export { FILL_BLOCK_EVENT, FILL_EVENT } from './fill-events'

/**
 * The ref of a hidden input that takes the guide's example (`FILL_EVENT`): `take` is given the
 * value, as the visitor would have chosen it. The latest `take` is called, never a stale one.
 */
export function useFill(take: (value: string) => void) {
  const latest = useRef(take)
  latest.current = take
  const [element, setElement] = useState<HTMLInputElement | null>(null)
  useEffect(() => {
    if (!element) return
    const on = (event: Event) => {
      const value = (event as CustomEvent<unknown>).detail
      if (typeof value === 'string') latest.current(value)
    }
    element.addEventListener(FILL_EVENT, on)
    return () => element.removeEventListener(FILL_EVENT, on)
  }, [element])
  return useCallback((node: HTMLInputElement | null) => setElement(node), [])
}
