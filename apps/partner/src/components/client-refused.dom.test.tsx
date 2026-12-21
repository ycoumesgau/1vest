// @vitest-environment happy-dom
// D2 v202 PAR-dossier-refuse (#1057): the banner of a client whose file 1vest refused (1 a), and
// a household's when no subscriber can subscribe, one of them refused (3). Never the reason.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ClientRefused, REFUSED_ID, WRITE_TO_ONEVEST } from './client-refused'
import { HOUSEHOLD_NONE_ID, HouseholdRefused } from './household-refused'

const show = (node: React.ReactElement) => {
  const box = document.createElement('div')
  box.innerHTML = renderToStaticMarkup(node)
  return box
}
const text = (el: Element) => (el.textContent ?? '').replace(/[  ]/g, ' ')
const links = (el: Element) =>
  [...el.querySelectorAll('a')].map((a) => [text(a), a.getAttribute('href')])

describe('ClientRefused (1 a)', () => {
  it('says the decision and its day, what stops, what goes on, and offers only « Écrire à 1vest »', () => {
    const el = show(
      <ClientRefused name="Camille Vasseur" rejectedOn="2026-12-03" form="female" locale="fr" />,
    )
    const banner = el.querySelector(`#${REFUSED_ID} .iv-banner--error`)
    expect(banner?.getAttribute('role')).toBe('status')
    const said = text(el)
    expect(said.includes('1vest n’a pas validé le dossier de Camille Vasseur')).toBe(true)
    expect(
      said.includes(
        'Décision du 03/12/2026. Aucune nouvelle souscription ne peut être faite pour elle',
      ),
    ).toBe(true)
    expect(
      said.includes('Ses placements, ses distributions et ses relevés continuent normalement.'),
    ).toBe(true)
    expect(
      said.includes('Camille Vasseur lit, de son côté, que vous lui expliquez la suite.'),
    ).toBe(true)
    expect(links(el)).toEqual([['Écrire à 1vest', WRITE_TO_ONEVEST]])
  })

  it('leaves the day out when the session does not read it, and speaks of him', () => {
    const said = text(
      show(<ClientRefused name="Lucien Bardoux" rejectedOn={null} form="male" locale="fr" />),
    )
    expect(said.includes('Décision du')).toBe(false)
    expect(said.includes('faite pour lui')).toBe(true)
  })
})

describe('HouseholdRefused (3)', () => {
  it('gives one line per subscriber, and a way out to the restricted one only', () => {
    const el = show(
      <HouseholdRefused
        subscribers={[
          { name: 'Antoine Mercadier', block: { kind: 'rejected', on: '2026-12-03' }, help: null },
          {
            name: 'Corentin Mercadier',
            block: { kind: 'restricted', at: '2026-12-10T09:00:00.000Z' },
            help: { first: 'Corentin', href: '/clients/c/remplir/identite' },
          },
        ]}
        locale="fr"
      />,
    )
    expect(el.querySelector(`#${HOUSEHOLD_NONE_ID}`) !== null).toBe(true)
    expect(text(el).includes('Aucun souscripteur du foyer ne peut souscrire')).toBe(true)
    expect([...el.querySelectorAll('li')].map(text)).toEqual([
      'Antoine Mercadier : 1vest n’a pas validé son dossier (décision du 03/12/2026).',
      'Corentin Mercadier : nouvelles opérations restreintes par la conformité de 1vest le 10/12/2026.',
    ])
    expect(links(el)).toEqual([
      ['Aider Corentin à mettre à jour', '/clients/c/remplir/identite'],
      ['Écrire à 1vest', WRITE_TO_ONEVEST],
    ])
  })

  it('every subscriber refused: the files of the household, with no update button', () => {
    const el = show(
      <HouseholdRefused
        subscribers={[
          { name: 'Antoine Mercadier', block: { kind: 'rejected', on: null }, help: null },
          { name: 'Corentin Mercadier', block: { kind: 'rejected', on: null }, help: null },
        ]}
        locale="fr"
      />,
    )
    expect(text(el).includes('1vest n’a pas validé les dossiers du foyer')).toBe(true)
    expect(links(el)).toEqual([['Écrire à 1vest', WRITE_TO_ONEVEST]])
  })
})
