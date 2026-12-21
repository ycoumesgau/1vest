import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// The texts read the session's language from the portal: French here.
vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { texts } = await import('@/lib/text')
const { SignSuspended } = await import('./sign-suspended')

const x = texts('fr')
const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/[  ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

describe('« La signature est suspendue » (D1 suite v10 `SignatureRestreinte`)', () => {
  it('says the update not made, by its date, with the way to make it', () => {
    const html = renderToStaticMarkup(
      <SignSuspended state={{ dueBy: '2027-01-24', updates: true }} x={x} />,
    )
    expect(plain(html).includes('La signature est suspendue')).toBe(true)
    expect(
      plain(html).includes(
        'La mise à jour de votre dossier attendue avant le 24/01/2027 n’est pas faite.',
      ),
    ).toBe(true)
    expect(html.includes('href="/profil/dossier/mise-a-jour"')).toBe(true)
  })
  it('gives no date it does not have', () => {
    const html = renderToStaticMarkup(
      <SignSuspended state={{ dueBy: null, updates: true }} x={x} />,
    )
    expect(plain(html).includes('La mise à jour de votre dossier n’est pas faite.')).toBe(true)
    expect(plain(html).includes('avant le')).toBe(false)
  })
  it('offers « Faire la mise à jour » to whom sends it alone', () => {
    const html = renderToStaticMarkup(
      <SignSuspended state={{ dueBy: '2027-01-24', updates: false }} x={x} />,
    )
    expect(plain(html).includes('La signature est suspendue')).toBe(true)
    expect(html.includes('mise-a-jour')).toBe(false)
  })
})
