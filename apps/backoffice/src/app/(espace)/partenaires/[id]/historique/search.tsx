'use client'

import { useEffect, useState } from 'react'

/** Below the frame's 600 px, as `history.css` narrows the head. */
const NARROW = '(max-width: 599.98px)'

/**
 * BO-51 « Historique »: the search field's text, « Rechercher dans l'historique » at 1280 and
 * « Rechercher » at 390 (D3 v201 `BO-51-historique`, `BO-51-historique-390`). A placeholder
 * cannot change by CSS alone; without the page's script the long one stays, and the field's
 * label names it at every width.
 */
export function HistorySearchInput({
  id,
  defaultValue,
  wide,
  narrow,
}: {
  id: string
  defaultValue: string
  wide: string
  narrow: string
}) {
  const [small, setSmall] = useState(false)
  useEffect(() => {
    const query = window.matchMedia(NARROW)
    const check = () => setSmall(query.matches)
    check()
    query.addEventListener('change', check)
    return () => query.removeEventListener('change', check)
  }, [])
  return (
    <input
      id={id}
      type="search"
      name="q"
      defaultValue={defaultValue}
      placeholder={small ? narrow : wide}
    />
  )
}
