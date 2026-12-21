import { createHash } from 'node:crypto'
import type { Branding } from '../firm/brand'
import { SEEDED_LOGOS } from '../firm/seeded-logos'

/**
 * PAR-61 as D2 v165 draws it: Hélianthe Patrimoine's space was prepared from its site, with its
 * logo (the canvas's own, invented) and its colour #7A3E12, which reads under white text as given.
 * Its head has not saved it yet, so the home says the space was prepared (« PAR-61 · États » 5).
 * The site is a reserved domain: « Relire le site » on it answers that it cannot be read.
 */
const hash = (key: string) =>
  createHash('sha256')
    .update(SEEDED_LOGOS[key]?.bytes ?? '')
    .digest('hex')
    .slice(0, 16)

export const HELIANTHE_BRANDING: Branding = {
  colors: { accent: '#7a3e12', original: '#7a3e12' },
  logo: {
    key: 'seed:helianthe.svg',
    type: 'image/svg+xml',
    name: 'logo-helianthe-patrimoine.svg',
    hash: hash('seed:helianthe.svg'),
    rasterKey: 'seed:helianthe.png',
    rasterHash: hash('seed:helianthe.png'),
  },
  site: { logo: true, accent: true, at: '2026-11-02T09:00:00.000Z' },
}
