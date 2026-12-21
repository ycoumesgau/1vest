import type { Locale } from '@1vest/i18n'
import { useState } from 'react'
import {
  Badge,
  Button,
  FoldCard,
  FoldCards,
  JourneyShell,
  KeyValue,
  PersonNeed,
  PersonRoles,
  PhaseBar,
  type Phases,
  RequirementItem,
  Requirements,
  SaveState,
  SubscriptionCard,
  SubscriptionCards,
  WhoActs,
} from '../../src'
import { entities, people } from '../data'
import type { Section } from '../types'

// The institutional journey (D0 v36, PRD investor 10.1). The funds are real institutional
// funds' names, taken as examples; the entities, people and dates are invented.

const institutional = {
  growth: '1vest Scale-up Fund IV',
  debt: '1vest Direct Lending VIII',
  planetary: '1vest Climate Transition Fund',
}

const names = [
  'Entité qui souscrit',
  'Dossier de l’entité',
  'Engagement',
  'Signatures',
  'Acceptation par 1vest',
] as const
const whySign =
  'Les signatures s’ouvrent une fois le dossier de l’entité approuvé par la conformité de 1vest.'
const whyAccept =
  '1vest examine votre engagement une fois toutes les signatures nécessaires recueillies.'

/** The phases of a subscription: `at` is the phase in progress. */
function phasesAt(at: number, waiting?: number): Phases {
  const phase = (i: number) => {
    const name = names[i] ?? ''
    if (i === waiting) return { name, state: 'waiting' as const, href: `#phase-${i + 1}` }
    if (i < at) return { name, state: 'done' as const, href: `#phase-${i + 1}` }
    if (i === at) return { name, state: 'current' as const, href: `#phase-${i + 1}` }
    if (i === 2) return { name, state: 'open' as const, href: `#phase-${i + 1}` }
    return { name, state: 'locked' as const, why: i === 3 ? whySign : whyAccept }
  }
  return [phase(0), phase(1), phase(2), phase(3), phase(4)]
}

/** The entity's file (INV-61): the section to act on first, open; then the others, folded. */
function Sections({ locale }: { locale: Locale }) {
  return (
    <FoldCards label="Sections du dossier">
      <FoldCard
        title="Identité de l’entité"
        meta="1 pièce sur 3 fournie"
        lead={{ icon: 'entity' }}
        state={{ tone: 'warning', label: '2 pièces à fournir' }}
        due
        flush
        // A point is left to the reader: « Ouvrir la section » alone (D0 v37).
        foot={
          <Button variant="secondary" size="sm">
            {'Ouvrir la section'}
          </Button>
        }
        locale={locale}
      >
        <Requirements>
          <RequirementItem
            title="Derniers comptes annuels"
            meta="Reçu le 25/11/2026"
            assignee={people.lpAdmin}
            state="refused"
            reason={{ title: 'Incomplet.', text: 'Il manque l’annexe des comptes.' }}
            action={
              <Button variant="secondary" size="sm">
                {'Remplacer'}
              </Button>
            }
            locale={locale}
          />
          <RequirementItem
            title="Statuts à jour"
            meta="Avant le 05/12/2026"
            assignee={people.lp}
            state="todo"
            action={<Button size="sm">{'Fournir'}</Button>}
            locale={locale}
          />
          <RequirementItem
            title="Extrait d’immatriculation de moins de trois mois"
            meta="Reçu le 24/11/2026"
            assignee={people.lp}
            state="accepted"
            locale={locale}
          />
        </Requirements>
      </FoldCard>
      <FoldCard
        title="Pouvoirs des signataires"
        meta="2 pièces sur 2 fournies"
        lead={{ icon: 'signature' }}
        state={{ tone: 'warning', label: 'À envoyer' }}
        due
        flush
        // All is provided, nothing is sent: « Envoyer pour revue » leads (D0 v37).
        foot={
          <>
            <Button size="sm">{'Envoyer pour revue'}</Button>
            <Button variant="tertiary" size="sm">
              {'Ouvrir la section'}
            </Button>
          </>
        }
        locale={locale}
      >
        <Requirements>
          <RequirementItem
            title="Délégation de pouvoirs"
            meta="Reçu le 26/11/2026"
            assignee={people.lp}
            state="received"
            locale={locale}
          />
          <RequirementItem
            title="Pièce d’identité du signataire"
            meta="Reçu le 26/11/2026"
            assignee={people.lp}
            state="received"
            locale={locale}
          />
        </Requirements>
      </FoldCard>
      <FoldCard
        title="Jordan Ferrandi"
        meta="Signataire, contact"
        lead={{ person: 'Jordan Ferrandi' }}
        state={{ tone: 'success', label: 'Complète' }}
        // A card the team added (D1 suite v31 13 a): « Retirer cette personne », then who added it.
        foot={
          <>
            <Button variant="secondary" size="sm">
              {'Modifier'}
            </Button>
            <Button variant="tertiary" size="sm" icon="delete">
              {'Retirer cette personne'}
            </Button>
          </>
        }
        footNote={'Fiche ajoutée par vous le 13/12/2026.'}
        locale={locale}
      >
        <p className="iv-t-subhead">{'Passeport reçu le 13/12/2026.'}</p>
      </FoldCard>
      <FoldCard
        title="Auto-certification fiscale"
        meta="2 pièces, envoyées le 25/11/2026"
        lead={{ icon: 'fact-check' }}
        state={{ tone: 'info', label: 'En cours de revue' }}
        flush
        locale={locale}
      >
        <Requirements>
          <RequirementItem
            title="Formulaire d’auto-certification"
            meta="Reçu le 25/11/2026"
            state="checking"
            locale={locale}
          />
        </Requirements>
      </FoldCard>
      <FoldCard
        title="Origine des fonds et compte"
        meta="Aucune pièce demandée"
        lead={{ icon: 'bank' }}
        state="none"
        locale={locale}
      />
      <FoldCard
        title="Bénéficiaires effectifs"
        meta="5 pièces sur 5, acceptées le 24/11/2026"
        lead={{ icon: 'graph' }}
        state="done"
        locale={locale}
      >
        <p>{'Toutes les pièces sont acceptées.'}</p>
      </FoldCard>
    </FoldCards>
  )
}

/** The people of an entity (INV-64): the person to act on first and open, the others folded. */
function People({ locale }: { locale: Locale }) {
  return (
    <FoldCards label="Personnes de l’entité">
      <FoldCard
        title={people.signatory1}
        meta="Directrice générale · Signataire, bénéficiaire effective"
        lead={{ person: people.signatory1 }}
        state={{ tone: 'warning', label: '1 pièce à fournir' }}
        due
        foot={
          <Button variant="secondary" size="sm">
            {'Modifier'}
          </Button>
        }
        locale={locale}
      >
        {/* Several roles, one pending: the tags are repeated in the open card (D0 v37). */}
        <PersonRoles
          roles={[{ kind: 'signatory', pending: 'pouvoirs en cours de contrôle' }, { kind: 'ubo' }]}
          locale={locale}
        />
        <KeyValue
          stacked
          items={[
            {
              label: 'Pièce d’identité',
              value: (
                <>
                  {'Aucune pièce reçue '}
                  <Badge tone="warning">{'À fournir'}</Badge>
                </>
              ),
            },
            { label: 'Fonction publique importante', value: 'Non, ni pour un proche' },
          ]}
        />
        <PersonNeed locale={locale}>
          {`Il manque la pièce d’identité d’${people.signatory1}.`}
        </PersonNeed>
      </FoldCard>
      <FoldCard
        title={people.signatory2}
        meta="Président · Représentant légal, signataire, bénéficiaire effectif"
        lead={{ person: people.signatory2 }}
        state="done"
        foot={
          <Button variant="secondary" size="sm">
            {'Modifier'}
          </Button>
        }
        locale={locale}
      >
        <PersonRoles
          roles={[{ kind: 'legal_rep' }, { kind: 'signatory' }, { kind: 'ubo' }]}
          locale={locale}
        />
        <KeyValue
          stacked
          items={[
            { label: 'Pièce d’identité', value: 'Passeport, valide jusqu’au 08/2031' },
            { label: 'Fonction publique importante', value: 'Non, ni pour un proche' },
          ]}
        />
      </FoldCard>
      <FoldCard
        title={people.lp}
        meta="Directeur financier · Contact"
        lead={{ person: people.lp }}
        state="done"
        // One role and nothing pending: the tags are not repeated (D0 v37).
        foot={
          <Button variant="secondary" size="sm">
            {'Modifier'}
          </Button>
        }
        locale={locale}
      >
        <KeyValue items={[{ label: 'Pièce d’identité', value: 'Non demandée pour un contact' }]} />
      </FoldCard>
    </FoldCards>
  )
}

function Journey({ locale }: { locale: Locale }) {
  const [at, setAt] = useState(1)
  const phases = phasesAt(1).map((phase, i) =>
    phase.state === 'locked'
      ? phase
      : {
          ...phase,
          onSelect: (event: { preventDefault(): void }) => {
            event.preventDefault()
            setAt(i)
          },
        },
  ) as unknown as Phases
  return (
    <div className="iv-pageframe" style={{ height: 720 }}>
      <div className="iv-pageframe__content" style={{ padding: 0 }}>
        <JourneyShell
          phases={
            <>
              <PhaseBar phases={phases} at={at} locale={locale} />
              <WhoActs
                who="me"
                band
                link={{ label: 'Voir les pièces', href: '#gallery-sections' }}
                locale={locale}
              >
                {'2 pièces à fournir, 1 section à envoyer'}
              </WhoActs>
            </>
          }
          title={`Dossier de ${entities.ormelune}`}
          save={<SaveState state="saved" time="10:47" locale={locale} />}
          later={{ label: 'Reprendre plus tard' }}
          mobile={{ label: 'Continuer sur mobile' }}
          next={{ label: 'Continuer' }}
          fixedFoot
          locale={locale}
        >
          <div className="iv-vstack" id="gallery-sections">
            <Sections locale={locale} />
          </div>
        </JourneyShell>
      </div>
    </div>
  )
}

export const phaseSections: Section[] = [
  {
    id: 'institutional-journey',
    title: 'Institutional journey (D0 v36)',
    specimens: [
      {
        name: 'JourneyShell without rail: PhaseBar, then WhoActs in a band, the foot fixed',
        covers: ['PhaseBar', 'WhoActs'],
        wide: true,
        Demo: Journey,
      },
      {
        name: 'PhaseBar (the file in review, the commitment in progress; the signatures; the acceptance awaited; back on a finished phase)',
        covers: [],
        wide: true,
        Demo: ({ locale }) => (
          <div className="iv-vstack" style={{ gap: 20 }}>
            <PhaseBar phases={phasesAt(2, 1)} at={2} locale={locale} />
            <PhaseBar phases={phasesAt(3)} at={3} locale={locale} />
            <PhaseBar phases={phasesAt(4, 4)} at={4} locale={locale} />
            <PhaseBar phases={phasesAt(2)} at={0} locale={locale} />
          </div>
        ),
      },
      {
        name: 'WhoActs (to you, to a colleague, plain, to 1vest; as a band and alone)',
        covers: [],
        wide: true,
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <WhoActs
              who="me"
              band
              link={{ label: 'Voir les pièces', href: '#gallery-sections' }}
              locale={locale}
            >
              {'3 pièces à fournir'}
            </WhoActs>
            <WhoActs who={{ name: people.lp }} band since="2026-11-24T10:00:00Z" locale={locale}>
              {'2 pièces à fournir'}
            </WhoActs>
            <WhoActs who={{ name: people.lp }} plain since="2026-11-24T10:00:00Z" locale={locale}>
              {'Choisit l’entité qui souscrit'}
            </WhoActs>
            <WhoActs who="onevest" band since="2026-11-24T10:00:00Z" locale={locale}>
              {'En revue par la conformité de 1vest'}
            </WhoActs>
            <WhoActs who="me" link={{ label: 'Répondre', href: '#gallery-reply' }} locale={locale}>
              {'1 demande attend votre réponse'}
            </WhoActs>
            <WhoActs who="onevest" since="2026-11-25T10:00:00Z" locale={locale}>
              {'1vest examine votre engagement'}
            </WhoActs>
          </div>
        ),
      },
      {
        name: 'FoldCard (the people of an entity, INV-64)',
        covers: ['FoldCard', 'FoldCards', 'PersonNeed'],
        Demo: People,
      },
      {
        name: 'FoldCard (the sections of an entity’s file, INV-61)',
        covers: [],
        Demo: Sections,
      },
      {
        name: 'SubscriptionCard (INV-10: to you; with 1vest; with a colleague)',
        covers: ['SubscriptionCard', 'SubscriptionCards'],
        Demo: ({ locale }) => (
          <SubscriptionCards locale={locale}>
            <SubscriptionCard
              fund={institutional.growth}
              entity={entities.ormelune}
              phases={phasesAt(1)}
              at={1}
              who={{ who: 'me', children: '3 pièces à fournir' }}
              resume={{ href: '#gallery-resume' }}
              locale={locale}
            />
            <SubscriptionCard
              fund={institutional.debt}
              entity={entities.vie}
              phases={phasesAt(4, 4)}
              at={4}
              who={{
                who: 'onevest',
                children: '1vest examine votre engagement',
                since: '2026-11-25T10:00:00Z',
              }}
              resume={{ href: '#gallery-resume' }}
              locale={locale}
            />
            <SubscriptionCard
              fund={institutional.planetary}
              entity={entities.retraite}
              phases={phasesAt(3)}
              at={3}
              who={{
                who: { name: people.lp },
                children: '1 signature attendue',
                since: '2026-11-24T10:00:00Z',
              }}
              resume={{ href: '#gallery-resume' }}
              locale={locale}
            />
          </SubscriptionCards>
        ),
      },
      {
        name: 'SubscriptionCard (D1 v270: the group before its entity, « Ouvrir »; no button)',
        covers: [],
        Demo: ({ locale }) => (
          <SubscriptionCards locale={locale}>
            <SubscriptionCard
              fund={institutional.growth}
              entity="Groupe Quercine, entité à choisir"
              phases={phasesAt(0)}
              at={0}
              who={{ who: { name: people.lp }, children: '1 entité à choisir' }}
              resume={{ href: '#gallery-resume' }}
              group
              open
              locale={locale}
            />
            <SubscriptionCard
              fund={institutional.growth}
              entity="Groupe Quercine, entité à choisir"
              phases={phasesAt(0)}
              at={0}
              who={{ who: 'me', children: '1 entité à choisir' }}
              resume={{ href: '#gallery-resume' }}
              group
              locale={locale}
            />
            <SubscriptionCard
              fund={institutional.growth}
              entity="Groupe Quercine, entité à choisir"
              phases={phasesAt(0)}
              at={0}
              who={{ who: { name: `${people.sales}, 1vest` }, children: 'envoyer le dossier' }}
              group
              locale={locale}
            />
          </SubscriptionCards>
        ),
      },
    ],
  },
]
