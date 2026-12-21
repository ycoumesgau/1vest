import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// INV-03 after the LP's answer, as a page (D1 v275 `InvitationAdministrateur`, `InvitationEtats`):
// its body and caption follow the tunnel's administrators, not the address.

const read = vi.hoisted(() => ({
  administrators: undefined as unknown,
  accepted: null as string | null,
}))
vi.mock('@1vest/portal/server', () => ({
  PATHS: { signIn: '/connexion', home: '/', invitationAnswered: '/invitation/reponse' },
  PublicFrame: ({ children }: { children: ReactNode }) => children,
  viewer: async () => ({ id: 'u-1', user: { noticeAcceptedAt: read.accepted } }),
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@/lib/tunnel', () => ({
  readTunnel: async () => ({
    subscriptionId: 's-1',
    fund: { name: '1vest Scale-up Fund IV' },
    expected: { party: 'you' },
    administrators: read.administrators,
  }),
  phasePath: () => '/engagement/s-1/entite',
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
const { default: Page } = await import('./page')

const nb = ' '
const aurelie = { name: 'Aurélie Montclar', civility: 'Mme', you: false }
const bastien = { name: 'Bastien Montclar', civility: 'M.', you: false }
const hugues = { name: 'Hugues Montclar', civility: 'M.', you: true }
const page = async (query: Record<string, string>, administrators: unknown) => {
  read.administrators = administrators
  const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve(query) }))
  return [...html.matchAll(/<p[^>]*>([^<]*)<\/p>/g)].map((m) => m[1]?.replaceAll('&#x27;', '’'))
}
const back = `Pour revenir plus tard, connectez-vous avec votre adresse e-mail${nb}: un code vous y est envoyé.`

describe('the page after the answer, read from the tunnel', () => {
  it('names who manages the team when the reader takes the file', async () => {
    expect(await page({ choix: 'take', souscription: 's-1' }, [aurelie, bastien])).toEqual([
      `Vous préparez le dossier de souscription à 1vest Scale-up Fund${nb}IV. Première étape${nb}: choisir l’entité qui souscrit.`,
      `${back} Pour inviter d’autres personnes, demandez à Aurélie${nb}Montclar ou à Bastien${nb}Montclar, qui gèrent l’équipe.`,
    ])
    expect(await page({ choix: 'take', souscription: 's-1' }, [hugues])).toEqual([
      `Vous préparez le dossier de souscription à 1vest Scale-up Fund${nb}IV et vous gérez l’équipe. Première étape${nb}: choisir l’entité qui souscrit.`,
      `${back} Vous pouvez inviter d’autres personnes dans Équipe et droits.`,
    ])
  })

  it('says the colleague manages the team once they answer, when no one does', async () => {
    expect((await page({ choix: 'hand_over', souscription: 's-1', a: 'Paul Estève' }, []))[0]).toBe(
      `Paul${nb}Estève prépare le dossier de souscription à 1vest Scale-up Fund${nb}IV. Dès sa réponse, la gestion de l’équipe lui revient. Vous gardez un accès en lecture pour suivre l’avancement, sans rien avoir à faire avant les signatures.`,
    )
  })
})

describe('« Commencer » and INV-04 (D1 v270, answer point 7)', () => {
  const href = async (query: Record<string, string>) => {
    read.administrators = [hugues]
    const html = renderToStaticMarkup(await Page({ searchParams: Promise.resolve(query) }))
    return /<a[^>]*href="([^"]*)"/.exec(html)?.[1]?.replaceAll('&amp;', '&')
  }

  it('goes through « Bienvenue » on to phase 1 until its gate is passed, then straight on', async () => {
    read.accepted = null
    expect(await href({ choix: 'take', souscription: 's-1' })).toBe(
      '/bienvenue?suite=%2Fengagement%2Fs-1%2Fentite',
    )
    read.accepted = '2026-12-07T09:00:00Z'
    expect(await href({ choix: 'take', souscription: 's-1' })).toBe('/engagement/s-1/entite')
  })

  it('« Ouvrir l’espace » after a handover leads home, which passes through « Bienvenue » itself', async () => {
    read.accepted = null
    expect(await href({ choix: 'hand_over', souscription: 's-1', a: 'Paul Estève' })).toBe('/')
  })
})
