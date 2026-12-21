'use client'

import type { InputHTMLAttributes } from 'react'
import { useFill } from './fill'

/**
 * A hidden input whose field keeps its value in its own state (a place of birth): it takes the
 * guide's example (`FILL_EVENT`, DL-08) and hands it to `onFill`, as the visitor's choice would.
 */
export function FillableInput({
  onFill,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & { onFill: (value: string) => void }) {
  const ref = useFill(onFill)
  return <input ref={ref} {...input} />
}
