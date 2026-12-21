import type { Locale } from '@1vest/i18n'
import type { ComponentType } from 'react'

/**
 * One block of the gallery. `covers` names every export of the kit it shows (its own name by
 * default): the kit's test checks that each component appears in at least one specimen.
 */
export type Specimen = {
  name: string
  covers?: string[]
  /** Takes the full width of the page instead of a column. */
  wide?: boolean
  Demo: ComponentType<{ locale: Locale }>
}

export type Section = { id: string; title: string; specimens: Specimen[] }
