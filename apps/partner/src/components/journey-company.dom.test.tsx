// @vitest-environment happy-dom
// PAR-31 by a company of the client (D2 v211 `PAR-31-etats`, #1245): the banner names the client
// then the company; step 1 offers the client's companies, one held greyed with why; step 3 sends
// to the company's signatory by name.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Holder } from '../lib/core'
import type { CompanyParty } from '../lib/subscriber-text'

const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { JourneyBanner } = await import('./journey-banner')
const { SendForm, StartForm } = await import('./journey-forms')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  replace.mockClear()
})
const render = (node: ReactNode) => {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const text = () => (document.body.textContent ?? '').replace(/\s/g, ' ')
const fact = (label: string) =>
  [...document.querySelectorAll('dt')]
    .find((dt) => dt.textContent === label)
    ?.nextElementSibling?.textContent?.replace(/\s/g, ' ')

const party: CompanyParty = {
  holderId: 'rouv',
  company: 'Rouvière Participations SAS',
  kind: 'family_holding',
  registration: '000000074',
  signer: { personId: 'p1', name: 'Étienne Rouvière', female: false, office: 'president' },
  owners: [{ name: 'Étienne Rouvière', shareBp: 10_000 }],
}
const rouv: Holder = {
  id: 'rouv',
  type: 'legal_entity',
  adviserFirmId: 'firm1',
  referentAdviserId: null,
  person: null,
  organisation: { legalName: 'Rouvière Participations SAS', legalForm: 'SAS' },
  file: null,
}

describe('the banner of an order by a company of the client', () => {
  it('names the client first, « Via sa société », then the company, its signatory and owner', () => {
    render(<JourneyBanner holder={rouv} file={null} referent={null} party={party} locale="fr" />)
    expect(document.querySelector('.par-banner__name')?.textContent).toBe(
      'Étienne RouvièreVia sa société',
    )
    expect(fact('Souscripteur')).toBe(
      'Rouvière Participations SAS, holding patrimoniale · SIREN 000 000 074 (fictif)',
    )
    expect(fact('Signataire')).toBe('Étienne Rouvière, président')
    expect(fact('Bénéficiaire effectif')).toBe('Étienne Rouvière, 100 %')
  })

  it('folds on a phone to one line and « Détails » (D2 v215 17)', () => {
    render(<JourneyBanner holder={rouv} file={null} referent={null} party={party} locale="fr" />)
    const narrow = document.querySelector('.par-banner__narrow')
    expect(narrow?.querySelector('p')?.textContent?.replace(/\s/g, ' ')).toBe(
      'Rouvière Participations SAS · signataire Étienne Rouvière',
    )
    expect(narrow?.querySelector('details > summary')?.textContent).toBe('Détails')
    expect(narrow?.querySelector('details dl')).not.toBeNull()
  })

  it('names the company first when the adviser does not follow its signatory (D2 v215 16)', () => {
    render(
      <JourneyBanner
        holder={rouv}
        file={null}
        referent={null}
        signedBy="Étienne Rouvière, président · suivi par Julien Abadie"
        locale="fr"
      />,
    )
    expect(document.querySelector('.par-banner__name')?.textContent).toBe(
      'Rouvière Participations SASSociété',
    )
    expect(fact('Signataire')).toBe('Étienne Rouvière, président · suivi par Julien Abadie')
    expect(fact('Souscripteur')).toBeUndefined()
  })

  it('repeats a file waiting on its representative (D2 v215 14)', () => {
    render(
      <JourneyBanner
        holder={rouv}
        file={null}
        referent={null}
        party={party}
        partyFile="Chez Étienne Rouvière, à confirmer"
        locale="fr"
      />,
    )
    expect(fact('Dossier de la société')).toBe('Chez Étienne Rouvière, à confirmer')
  })

  it('stays the company’s own banner with no party', () => {
    render(<JourneyBanner holder={rouv} file={null} referent={null} locale="fr" />)
    expect(text()).not.toContain('Via sa société')
  })
})

const start = (subscriberId: string | null) =>
  render(
    <StartForm
      action={async () => null}
      steps={[]}
      railTitle="Souscription"
      clients={[{ value: 'h1', label: 'Étienne Rouvière' }]}
      clientId="h1"
      subscriber={{ label: 'Étienne Rouvière, en nom propre', meta: 'Dossier validé' }}
      fileDraft="Le dossier se complète avec la souscription."
      classes={[{ value: 'a', label: 'VCE 3 · part A', fundId: 'f1' }]}
      classId="a"
      subscriberName="Étienne Rouvière"
      companies={[
        {
          value: 'rouv',
          label: 'Rouvière Participations SAS',
          meta: 'Holding patrimoniale · signataire Étienne Rouvière, président',
          short: 'Holding · signataire Étienne Rouvière',
          disabled: false,
        },
        { value: 'held', label: 'Santerre Participations SAS', meta: 'Restreinte', disabled: true },
        {
          value: 'alcyon',
          label: 'Alcyon Invest SAS',
          meta: 'Holding · signataire à désigner dans le dossier de la société',
          disabled: true,
          complete: {
            label: 'Compléter le dossier d’Alcyon Invest SAS',
            href: '/clients/h1/societe/alcyon/personnes',
          },
        },
      ]}
      subscriberId={subscriberId}
      companyNote={subscriberId ? 'Étienne Rouvière signe pour Rouvière Participations SAS' : null}
      locale="fr"
    />,
  )
const radio = (value: string) =>
  document.querySelector<HTMLInputElement>(`input[name="subscriber"][value="${value}"]`)

describe('PAR-31 step 1, the client’s companies', () => {
  it('offers them after the client’s own card, one held greyed', () => {
    start(null)
    expect(
      [...document.querySelectorAll('input[name="subscriber"]')].map((i) =>
        i.getAttribute('value'),
      ),
    ).toEqual(['own', 'rouv', 'held', 'alcyon'])
    expect(radio('own')?.checked).toBe(true)
    expect(radio('held')?.disabled).toBe(true)
    // With no signatory, greyed, and its step 3 one click away (D2 v215 14).
    expect(radio('alcyon')?.disabled).toBe(true)
    const complete = [...document.querySelectorAll('a')].find((a) =>
      a.textContent?.startsWith('Compléter le dossier'),
    )
    expect(complete?.getAttribute('href')).toBe('/clients/h1/societe/alcyon/personnes')
    expect(radio('rouv')?.disabled).toBe(false)
    expect(text()).toContain('Le dossier se complète avec la souscription.')
  })

  it('keeps each card’s short line for a phone beside its full one (D2 v215 17)', () => {
    start(null)
    const card = radio('rouv')?.closest('label')
    expect(card?.querySelector('.par-subscriber__wide')?.textContent).toBe(
      'Holding patrimoniale · signataire Étienne Rouvière, président',
    )
    expect(card?.querySelector('.par-subscriber__short')?.textContent).toBe(
      'Holding · signataire Étienne Rouvière',
    )
    // One line only where it has no short form.
    expect(radio('held')?.closest('label')?.querySelector('.par-subscriber__short')).toBeNull()
  })

  it('moves to the company chosen, the part kept; back to the client in their own name', () => {
    start(null)
    act(() => radio('rouv')?.click())
    expect(replace).toHaveBeenLastCalledWith(
      '/souscriptions/nouvelle?client=h1&souscripteur=rouv&part=a',
      { scroll: false },
    )
    start('rouv')
    expect(radio('rouv')?.checked).toBe(true)
    // Who reads and signs for the company, in place of the client's own file.
    expect(text()).toContain('Étienne Rouvière signe pour Rouvière Participations SAS')
    expect(text()).not.toContain('Le dossier se complète avec la souscription.')
    act(() => radio('own')?.click())
    expect(replace).toHaveBeenLastCalledWith('/souscriptions/nouvelle?client=h1&part=a', {
      scroll: false,
    })
  })
})

describe('PAR-31 step 3 for a company (state 7)', () => {
  it('sends to its signatory by name, with the company’s rows and to whom the form goes', () => {
    render(
      <SendForm
        action={async () => null}
        steps={[]}
        railTitle="Souscription"
        id="o1"
        summary="Étienne Rouvière, via Rouvière Participations SAS"
        attested={false}
        female={false}
        company={{
          name: 'Rouvière Participations SAS',
          signer: 'Étienne Rouvière',
          office: 'président',
          sent: 'Envoyé le 28/11/2026 · en attente de Étienne Rouvière',
          addressed: 'Le bulletin est au nom de Rouvière Participations SAS.',
        }}
        locale="fr"
      />,
    )
    const rows = [...document.querySelectorAll('.iv-req__title')].map((p) => p.textContent)
    expect(rows).toEqual([
      'Attester l’adéquation',
      'Confirmer et signer le dossier de la société',
      'Valider le dossier de la société et les pouvoirs du signataire',
      'Ouvrir le document d’informations clés',
      'Accepter les déclarations, pour la société',
      'Signer le bulletin, en tant que président',
    ])
    expect(text()).toContain('Envoyé le 28/11/2026 · en attente de Étienne Rouvière')
    expect(text()).toContain('Le bulletin est au nom de Rouvière Participations SAS.')
    const send = [...document.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Envoyer'),
    )
    expect(send?.textContent).toBe('Envoyer à Étienne Rouvière')
    expect(send?.getAttribute('aria-describedby')).toBeNull()
  })

  it('holds the sending with why until 1vest has validated the company’s file', () => {
    render(
      <SendForm
        action={async () => null}
        steps={[]}
        railTitle="Souscription"
        id="o1"
        summary="Étienne Rouvière, via Rouvière Participations SAS"
        attested
        female={false}
        company={{
          name: 'Rouvière Participations SAS',
          signer: 'Étienne Rouvière',
          office: 'président',
          sent: null,
          addressed: 'Le bulletin est au nom de Rouvière Participations SAS.',
          held: 'Vous pourrez l’envoyer à Étienne Rouvière une fois le dossier validé.',
        }}
        locale="fr"
      />,
    )
    const send = [...document.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Envoyer'),
    )
    const held = send?.disabled === true || send?.getAttribute('aria-disabled') === 'true'
    expect(held).toBe(true)
    expect(send?.getAttribute('aria-describedby')).toBe('par-company-held')
    expect(document.getElementById('par-company-held')?.textContent).toBe(
      'Vous pourrez l’envoyer à Étienne Rouvière une fois le dossier validé.',
    )
  })

  it('puts a company file never sent first, « À vous », the send held (D2 v215 15)', () => {
    render(
      <SendForm
        action={async () => null}
        steps={[]}
        railTitle="Souscription"
        id="o1"
        summary="Étienne Rouvière, via Rouvière Participations SAS"
        attested
        female={false}
        company={{
          name: 'Rouvière Participations SAS',
          signer: 'Étienne Rouvière',
          office: 'président',
          sent: null,
          addressed: 'Le bulletin est au nom de Rouvière Participations SAS.',
          held: 'Envoyez d’abord le dossier de la société.',
          unsent: {
            meta: 'Étape 4 sur 6 · enregistré le 14/12/2026',
            href: '/clients/c/societe/rouv/fiscalite',
          },
        }}
        locale="fr"
      />,
    )
    const rows = [...document.querySelectorAll('.iv-req__title')].map((p) => p.textContent)
    expect(rows.slice(0, 2)).toEqual([
      'Terminer et envoyer le dossier de la société',
      'Adéquation attestée',
    ])
    const resume = [...document.querySelectorAll('a')].find(
      (a) => a.textContent === 'Reprendre le dossier',
    )
    expect(resume?.getAttribute('href')).toBe('/clients/c/societe/rouv/fiscalite')
    expect(text()).toContain('Après votre envoi')
    expect(document.getElementById('par-company-held')?.textContent).toBe(
      'Envoyez d’abord le dossier de la société.',
    )
  })

  it('keeps a validated file’s two lines « Fait », dated', () => {
    render(
      <SendForm
        action={async () => null}
        steps={[]}
        railTitle="Souscription"
        id="o1"
        summary="Étienne Rouvière, via Rouvière Participations SAS"
        attested
        female={false}
        company={{
          name: 'Rouvière Participations SAS',
          signer: 'Étienne Rouvière',
          office: 'président',
          sent: null,
          addressed: 'Le bulletin est au nom de Rouvière Participations SAS.',
          done: {
            confirmed: 'Par Étienne Rouvière, le 30/11/2026',
            validated: 'Par 1vest, le 03/12/2026',
          },
        }}
        locale="fr"
      />,
    )
    const done = [...document.querySelectorAll('.iv-req')]
      .filter((li) => li.querySelector('.iv-badge')?.textContent === 'Fait')
      .map((li) => li.querySelector('.iv-req__meta')?.textContent)
    expect(done).toEqual(['Par Étienne Rouvière, le 30/11/2026', 'Par 1vest, le 03/12/2026'])
  })
})

describe('PAR-31 step 1, a company’s draft whose signatory this adviser does not follow (16)', () => {
  it('shows the company alone as the client, read only, and who subscribes', () => {
    render(
      <StartForm
        action={async () => null}
        steps={[]}
        railTitle="Souscription"
        clients={[{ value: 'other', label: 'Maëlle Quintrel' }]}
        clientId="rouv"
        subscriber={{ label: 'Rouvière Participations SAS', meta: 'Dossier en cours' }}
        fileDraft={null}
        classes={[{ value: 'a', label: 'VCE 3 · part A', fundId: 'f1' }]}
        classId="a"
        subscriberName="Rouvière Participations SAS"
        order="o1"
        fixed={{
          client: 'Rouvière Participations SAS',
          subscriber: 'Rouvière Participations SAS, holding patrimoniale',
        }}
        locale="fr"
      />,
    )
    expect(document.querySelector('select[name="client"]')).toBeNull()
    expect(document.querySelector<HTMLInputElement>('input[name="client"]')?.value).toBe('rouv')
    expect(fact('Client')).toBe('Rouvière Participations SAS Fixé par le brouillon')
    expect(fact('Souscripteur')).toBe('Rouvière Participations SAS, holding patrimoniale')
    expect(text()).not.toContain('Maëlle Quintrel')
    // No other subscriber to pick: the draft fixed it.
    expect(document.querySelector('input[name="subscriber"]')).toBeNull()
  })
})
