'use client'

import { type Replacements, setReplacements } from '@1vest/i18n'
import type { ReactNode } from 'react'

/**
 * Hands the page's client components the texts its server read (`PortalBody`): set before they
 * render, so that a text reads the same in the server's HTML and once hydrated.
 */
export function ReplacedTexts({ texts, children }: { texts: Replacements; children: ReactNode }) {
  // In the browser only: the server keeps its own, read again in the background.
  if (typeof window !== 'undefined') setReplacements(texts)
  return children
}
