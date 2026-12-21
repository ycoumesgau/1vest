import { keys, placeholdersOf, t } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import { texts } from './text'
import type { VehicleEntity } from './tunnel'
import { aifUnconfirmed, cardOf, fundLineOf, lostBody } from './vehicle'

// INV-60's cards by their file's state, and who to write to when the right to choose is lost
// (D1 v271 `VehiculeEtats`, v275 « qui gère l'équipe »), word for word.

const x = texts('fr')
const nb = ' '
const file = (over: Partial<NonNullable<VehicleEntity['file']>>): VehicleEntity['file'] => ({
  status: 'draft',
  approvedAt: null,
  nextReviewAt: null,
  sentAt: null,
  rejectedAt: null,
  ...over,
})
const card = (f: VehicleEntity['file']) => {
  const c = cardOf(f, false, x)
  return [c.badge?.tone, c.badge?.label, c.meta, c.disabled]
}

describe('an entity card by its file', () => {
  it('reads each state the frames draw', () => {
    expect(card(null)).toEqual(['info', 'À compléter', 'Dossier à constituer', false])
    expect(card(file({ status: 'draft' }))).toEqual([
      'info',
      'À compléter',
      'Dossier à constituer',
      false,
    ])
    expect(
      card(
        file({
          status: 'approved',
          approvedAt: '2025-06-12T10:00:00Z',
          nextReviewAt: '2028-06-12',
        }),
      ),
    ).toEqual([
      'success',
      'À jour',
      `Dossier validé le${nb}12/06/2025, à revoir avant le${nb}12/06/2028`,
      false,
    ])
    for (const status of ['submitted', 'in_review'])
      expect(card(file({ status, sentAt: '2026-11-24T09:00:00Z' }))).toEqual([
        'info',
        'En cours de revue',
        `Dossier envoyé le${nb}24/11/2026, en revue par la conformité de 1vest`,
        false,
      ])
    expect(card(file({ status: 'info_requested' }))).toEqual([
      'warning',
      'Informations demandées',
      '1vest attend des compléments au dossier. Vous y répondez à l’étape suivante.',
      false,
    ])
    expect(card(file({ status: 'update_due', nextReviewAt: '2026-06-12' }))).toEqual([
      'warning',
      'Revue à faire',
      `Revue dépassée depuis le${nb}12/06/2026. La mise à jour se fait à l’étape suivante, avant les signatures.`,
      false,
    ])
  })

  it('shows a restricted entity without letting it be chosen', () => {
    expect(card(file({ status: 'restricted' }))).toEqual([
      'error',
      'Restreinte',
      'Nouvelles souscriptions suspendues par 1vest. Votre contact chez 1vest vous en dit plus.',
      true,
    ])
  })

  it('shows a refused entity with the day of the refusal, never chosen (D1 v276)', () => {
    expect(card(file({ status: 'rejected', rejectedAt: '2026-11-18T09:30:00Z' }))).toEqual([
      'error',
      'Dossier refusé',
      `La conformité de 1vest a refusé le dossier de cette entité le${nb}18/11/2026. Elle ne peut pas souscrire. Votre contact chez 1vest vous en dit plus.`,
      true,
    ])
    // Never « À compléter »; with no day of decision, no sentence is invented.
    expect(card(file({ status: 'rejected' }))).toEqual(['error', 'Dossier refusé', null, true])
  })

  it('invents no state for a reader who may not see it', () => {
    const c = cardOf(null, true, x)
    expect([c.badge, c.meta, c.disabled]).toEqual([null, null, false])
  })

  it('writes no date it does not have', () => {
    expect(card(file({ status: 'in_review' }))[2]).toBeNull()
    expect(card(file({ status: 'update_due' }))[2]).toBeNull()
  })
})

describe('the banner when the right to choose is lost', () => {
  const person = (name: string, you = false) => ({ name, civility: null, you })
  const start = `Votre accès à cette souscription a changé${nb}: le choix n’est pas enregistré. Pour retrouver cet accès, écrivez à `
  const say = x.say

  it('names one to three who manage the team, then two of their number', () => {
    const [a, b, c, d] = ['Hugues Montclar', 'Aurélie Montclar', 'Bastien Montclar', 'Clara Roux']
    expect(lostBody([person(a as string)], say)).toBe(
      `${start}Hugues${nb}Montclar, qui gère l’équipe.`,
    )
    expect(lostBody([person(a as string), person(b as string)], say)).toBe(
      `${start}Hugues${nb}Montclar ou à Aurélie${nb}Montclar, qui gèrent l’équipe.`,
    )
    expect(
      lostBody(
        [a, b, c].map((n) => person(n as string)),
        say,
      ),
    ).toBe(
      `${start}Hugues${nb}Montclar, à Aurélie${nb}Montclar ou à Bastien${nb}Montclar, qui gèrent l’équipe.`,
    )
    expect(
      lostBody(
        [a, b, c, d].map((n) => person(n as string)),
        say,
      ),
    ).toBe(
      `${start}l’une des 4 personnes qui gèrent l’équipe, par exemple Hugues${nb}Montclar ou Aurélie${nb}Montclar.`,
    )
  })

  it('leaves the reader out, and names no one it does not know', () => {
    expect(lostBody([person('Paul Estève', true), person('Hugues Montclar')], say)).toBe(
      `${start}Hugues${nb}Montclar, qui gère l’équipe.`,
    )
    expect(lostBody([person('Paul Estève', true)], say)).toBe(
      `${start}l’administrateur de votre équipe.`,
    )
    expect(lostBody(undefined, say)).toBe(`${start}l’administrateur de votre équipe.`)
  })
})

describe('the step’s texts', () => {
  it('has the same placeholders in French and English', () => {
    const ours = keys.filter((k) => k.startsWith('inv.vehicle.'))
    expect(ours.length).toBeGreaterThan(40)
    expect(
      ours.filter((k) => placeholdersOf(t(k, 'fr')).join() !== placeholdersOf(t(k, 'en')).join()),
    ).toEqual([])
  })
})

describe('a fund’s type on the kind’s line (D1 v278, #790 point 5)', () => {
  const line = (kind: string, fundType: string | null, fundConfirmed = false) =>
    fundLineOf({ kind, fundType, fundConfirmed }, x)
  it('names an AIF declared, to be checked until compliance confirms it', () => {
    expect(line('investment_fund', 'aif')).toEqual({
      label: 'Fonds d’investissement alternatif (FIA)',
      mark: 'Déclarée par vous, à vérifier par 1vest à la revue du dossier',
    })
    expect(line('investment_fund', 'aif', true)?.mark).toBe(null)
    expect(line('investment_fund', 'ucits')).toEqual({ label: 'OPCVM', mark: null })
    expect(line('investment_fund', null)).toBe(null)
    expect(line('holding', 'aif')).toBe(null)
    // The file approved with the AIF set aside: never « Confirmée ».
    expect(aifUnconfirmed({ kind: 'investment_fund', fundType: 'aif' })).toBe(true)
    expect(aifUnconfirmed({ kind: 'investment_fund', fundType: 'aif', fundConfirmed: true })).toBe(
      false,
    )
    expect(aifUnconfirmed({ kind: 'investment_fund', fundType: 'ucits' })).toBe(false)
  })
})
