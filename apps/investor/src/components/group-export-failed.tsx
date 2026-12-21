'use client'

import { type ReactNode, useEffect, useState } from 'react'

/** Where the group's spreadsheet is served from (`groupe/export/route.ts`). */
export const GROUP_EXPORT_PATH = '/groupe/export'

/**
 * The banner of a failed export of the group's figures (D1 v221 `OperationsExportEchec`, the
 * frame of INV-23's same export), put away once the export is asked again: a file that comes
 * back leaves the page where it is, so the banner and the address's `export=failed` go at the
 * click. If that export fails too, the route sends back with the banner again.
 */
export function GroupExportFailed({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(true)
  useEffect(() => {
    const asked = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a')
      if (!link || new URL(link.href, location.href).pathname !== GROUP_EXPORT_PATH) return
      setShown(false)
      const here = new URL(location.href)
      here.searchParams.delete('export')
      history.replaceState(history.state, '', `${here.pathname}${here.search}`)
    }
    document.addEventListener('click', asked)
    return () => document.removeEventListener('click', asked)
  }, [])
  return shown ? children : null
}
