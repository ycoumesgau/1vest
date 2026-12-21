'use client'

import { type ComponentProps, createContext, type ReactNode, useContext } from 'react'
import { AppFooter } from '../app/navigation'
import type { WithLocale } from '../core'
import { BuilderCredit, type BuilderLinks } from './credit-line'

/** What a portal's body gives its pages: the addresses, and the photo's address (home only). */
export type BuilderCreditValue = { links: BuilderLinks; photo?: string }

const BuilderCreditContext = createContext<BuilderCreditValue | undefined>(undefined)

/** D0 v167: the builder's signature the pages below draw (`CreditedFooter`, the presentation window). */
export function BuilderCreditProvider({
  value,
  children,
}: {
  value: BuilderCreditValue
  children: ReactNode
}) {
  return <BuilderCreditContext.Provider value={value}>{children}</BuilderCreditContext.Provider>
}

/** `AppFooter` with the signature of the page's provider; without one (a gallery), as it is. */
export function CreditedFooter(props: ComponentProps<typeof AppFooter>) {
  const credit = useContext(BuilderCreditContext)
  return <AppFooter credit={credit?.links} {...props} />
}

/** The window's block, from the page's provider; nothing without one. */
export function BuilderCreditHere({ locale }: WithLocale) {
  const credit = useContext(BuilderCreditContext)
  return credit ? <BuilderCredit links={credit.links} photo={credit.photo} locale={locale} /> : null
}
