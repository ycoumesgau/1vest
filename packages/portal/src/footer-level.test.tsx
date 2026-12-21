// The « Accessibilité » link states the level of the last RGAA self-assessment (issue #53, RGAA's
// mention): `docs/accessibility/rgaa-4.1-self-assessment.md` says « partiellement conforme ».
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ACCESSIBILITY_LEVEL, PortalFooter } from './client'

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn() }) }))

const assessment = readFileSync(
  join(__dirname, '../../../docs/accessibility/rgaa-4.1-self-assessment.md'),
  'utf8',
)

describe('the accessibility link of the footer', () => {
  it('states the level the self-assessment found, in both languages', () => {
    expect(assessment.includes('« partiellement conforme »')).toBe(true)
    expect(ACCESSIBILITY_LEVEL).toBe('partial')
    expect(renderToStaticMarkup(<PortalFooter locale="fr" />)).toContain(
      'Accessibilité : partiellement conforme',
    )
    expect(renderToStaticMarkup(<PortalFooter locale="en" />)).toContain(
      'Accessibility: partially compliant',
    )
  })
})
