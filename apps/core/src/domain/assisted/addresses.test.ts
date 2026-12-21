import { describe, expect, it } from 'vitest'
import { withoutAddresses } from './addresses'

describe('a free text bound for the timeline holds no address', () => {
  it.each([
    ['06 39 98 00 01', '[phone]'],
    ['0639980001', '[phone]'],
    ['06.39.98.00.01', '[phone]'],
    ['06-39-98-00-01', '[phone]'],
    ['06/39/98/00/01', '[phone]'],
    ['06–39–98–00–01', '[phone]'],
    ['06  39 98 00 01', '[phone]'],
    ['+33 6 39 98 00 01', '[phone]'],
    ['+33 (0)6 39 98 00 01', '[phone]'],
    ['0033 6 39 98 00 01', '[phone]'],
    ['+1 617 555 0100', '[phone]'],
    ['Appelée au 01 45 00 00 00, puis au 06 39 98 00 01.', 'Appelée au [phone], puis au [phone].'],
    ['camille@example.org', '[email]'],
    ['camille.vasseur@exemple.fr.', '[email].'],
    ['camille @ example.org', '[email]'],
    ['camille(at)example.org', '[email]'],
    ['camille [at] example.org', '[email]'],
  ])('masks %s', (text, masked) => {
    expect(withoutAddresses(text)).toBe(masked)
  })

  it.each([
    'Disponible à partir du 15.12.2026.',
    'Rendez-vous le 2026-12-15',
    'le 06.12.2026 au matin',
    'placer 10 000 000 € via ma holding',
    'SIREN 552 100 554',
    'SIRET 552 100 554 00018',
    'Je suis née à Boston, joignable le matin.',
  ])('keeps %s', (text) => {
    expect(withoutAddresses(text)).toBe(text)
  })
})
