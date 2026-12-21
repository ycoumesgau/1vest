import type { ElementType, ReactNode } from 'react'

// Not part of the kit's index: a helper of the chrome (side menu, bars), not a component.
/**
 * A logo that leads to the application's home: a link when `href` is given, the logo itself
 * otherwise. The link is named by the logo's own alt text.
 */
export function HomeLink({
  href,
  as: As = 'a',
  children,
}: {
  href?: string
  as?: ElementType
  children: ReactNode
}) {
  if (!href) return <>{children}</>
  return (
    <As href={href} className="iv-homelink">
      {children}
    </As>
  )
}
