import { appSections } from './specimens/app'
import { businessSections } from './specimens/business'
import { entrySections } from './specimens/entry'
import { foundationSections } from './specimens/foundations'
import { guideSections } from './specimens/guide'
import { identitySections } from './specimens/identity'
import { journeySections } from './specimens/journey'
import { layoutSections } from './specimens/layout'
import { lifeSections } from './specimens/life'
import { phaseSections } from './specimens/phases'
import { readingSections } from './specimens/reading'
import { runSections } from './specimens/runs'
import { siteSections } from './specimens/site'
import type { Section } from './types'

/** Every section of the gallery, in the order of the page. */
export const gallerySections: Section[] = [
  ...foundationSections,
  ...appSections,
  ...journeySections,
  ...phaseSections,
  ...readingSections,
  ...layoutSections,
  ...businessSections,
  ...lifeSections,
  ...runSections,
  ...siteSections,
  ...guideSections,
  ...entrySections,
  ...identitySections,
]
