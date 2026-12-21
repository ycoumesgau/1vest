import type { MessageKey } from '@1vest/i18n'
import type { JourneyStep } from '@1vest/ui'
import type { JourneyTexts } from '@/components/journey'
import type { HolderCase, InvestorFile, Subscription } from './core'
import type { Texts } from './text'

/**
 * The steps of a subscription prepared for the client (D1 `Rail`, flow « retour »): the
 * information, the fund and its key information, the amount, the declarations, the summary
 * and the signature. The confirmation (INV-55) follows the five.
 */
export const STEPS = ['informations', 'fonds', 'montant', 'declarations', 'signature'] as const

/**
 * The direct journey of a client whose file is still to make (D1 `Rail`, flow « direct »): the
 * fund, then the file (INV-40 to INV-48, the test INV-46 and INV-47 among them), then the order.
 */
export const DIRECT_STEPS = [
  'fonds',
  'avant-de-commencer',
  'identite',
  'coordonnees',
  'situation',
  'residence-fiscale',
  'banque',
  'test',
  'recapitulatif',
  'montant',
  'declarations',
  'signature',
] as const

/**
 * The file made on its own, before any subscription (D1 v201 `Rail`, flow « dossier »): the
 * steps of the file without the test, which depends on the fund and comes with the first order.
 */
export const DOSSIER_STEPS = [
  'avant-de-commencer',
  'identite',
  'coordonnees',
  'situation',
  'residence-fiscale',
  'banque',
  'recapitulatif',
] as const

/**
 * A direct order of a client already known, her file approved before it: the return rail (D1
 * `Rail`, « retour ») with the test before the amount, since a direct order is never signed
 * without it (PRD 1.1 [D]; O1 is asked for each order, INV-46).
 */
export const KNOWN_STEPS = [
  'informations',
  'fonds',
  'test',
  'montant',
  'declarations',
  'signature',
] as const

/**
 * A direct order whose holder's file was sent before it and is not approved yet: the file is not
 * walked again (`core` no longer takes it from her), the test comes before the amount.
 */
export const SENT_STEPS = ['fonds', 'test', 'montant', 'declarations', 'signature'] as const

/**
 * A company's order, signed by its representative (D1 (suite) v64 4 c): the order's steps from
 * the fund, where the key information document is read; « Vos informations » is his own file, and
 * the company's was confirmed and approved on its page (4 b).
 */
export const COMPANY_STEPS = ['fonds', 'montant', 'declarations', 'signature'] as const

export type StepSlug = (typeof STEPS)[number] | (typeof DIRECT_STEPS)[number]
export type Flow = 'retour' | 'direct' | 'dossier' | 'connu' | 'envoye' | 'societe'

/**
 * « Modifier ma situation financière » on INV-20 « Montant » (#920): the file's step « situation »
 * on the direct rail, its card on INV-101 for a file approved before; a file sent and waiting is
 * not hers to change, so no link.
 */
export function situationHref(flow: Flow, id: string): string | null {
  if (flow === 'direct') return `/souscrire/${id}/situation`
  if (flow === 'retour' || flow === 'connu') return '/profil/dossier#c-situation'
  return null
}

/** The statuses in which the holder writes the file (`core`'s `OPEN_TO_HOLDER`). */
export const FILE_OPEN = ['draft', 'info_requested', 'update_due', 'restricted']

/** The rails of an advised order: hers, or a company's she signs for (4 c). */
const advisedRail = (flow: Flow) => flow === 'retour' || flow === 'societe'

export const stepsOf = (flow: Flow): readonly StepSlug[] =>
  ({
    direct: DIRECT_STEPS,
    dossier: DOSSIER_STEPS,
    connu: KNOWN_STEPS,
    envoye: SENT_STEPS,
    retour: STEPS,
    societe: COMPANY_STEPS,
  })[flow]

/** Where a flow's steps live: under the order, or `/dossier` for the file on its own. */
export const baseOf = (id: string, flow: Flow) =>
  flow === 'dossier' ? '/dossier' : `/souscrire/${id}`

/**
 * Which rail an order runs (D1 `Rail`): the return one for an advised order; for a direct one,
 * the file's steps while the holder has none approved before the order, so that a file approved
 * or sent on the way keeps the rail the client started. A client already known runs the return
 * rail with the test (`connu`); one whose file was sent before the order, and waits, the order's
 * steps with the test (`envoye`).
 */
export function flowOf(
  sub: Pick<Subscription, 'channel' | 'createdAt'>,
  file:
    | (Pick<InvestorFile, 'approvedAt'> & Partial<Pick<InvestorFile, 'status' | 'blocks'>>)
    | null,
): Flow {
  if (sub.channel !== 'direct' || !file) return 'retour'
  const approved = file.approvedAt
  if (approved) return !sub.createdAt || approved <= sub.createdAt ? 'connu' : 'direct'
  if (!file.status || FILE_OPEN.includes(file.status)) return 'direct'
  // Sent before the order: her last confirmation of a card came before it.
  const sent = (file.blocks ?? [])
    .map((b) => b.confirmedByHolderAt)
    .filter((t): t is string => Boolean(t))
    .sort()
    .at(-1)
  return sub.createdAt && (!sent || sent <= sub.createdAt) ? 'envoye' : 'direct'
}

/**
 * What holds an order out of her hands, as `core` says it (`blockedBy`): a United States person,
 * an account outside the EU and the EEA. The portal never derives it from the file: `core`
 * refuses her own writes on the order on the same rule (409 `holder_case`), direct or advised. A
 * missing field holds nothing.
 */
export const offlineOf = (sub: Pick<Subscription, 'blockedBy'>): HolderCase[] =>
  (sub.blockedBy ?? []).filter((c): c is HolderCase => c === 'us_person' || c === 'outside_eea')

/** Where a direct order so held stops: its file sent, the rest « Avec notre équipe » (D1 v215). */
export const OFFLINE_STEP = 'dossier-envoye'

/**
 * Where an advised order so held stops, in place of INV-52 to INV-54: the order read only, the
 * rest « Avec votre conseiller » (D1 v217 `SouscriptionConseilleeBloquee`).
 */
export const ADVISED_HELD_STEP = 'avec-votre-conseiller'

/** The state an order held by `core` shows, by its channel; null when nothing holds it. */
export const heldPathOf = (sub: Pick<Subscription, 'id' | 'blockedBy' | 'channel'>) =>
  offlineOf(sub).length === 0
    ? null
    : `/souscrire/${sub.id}/${sub.channel === 'direct' ? OFFLINE_STEP : ADVISED_HELD_STEP}`

/**
 * The order's steps beyond the file, not offered online in that case: on the rail, from the
 * amount on, `iv-step--na` with « Avec notre équipe » (D1 v215 `Rail`, `na`).
 */
const ORDER_STEPS: readonly StepSlug[] = ['montant', 'declarations', 'signature']

export function journeySteps(
  id: string,
  current: StepSlug | 'confirmation' | typeof OFFLINE_STEP,
  x: Texts,
  flow: Flow = 'retour',
): JourneyStep[] {
  const steps = stepsOf(flow)
  // Sent with the order held: every step before the amount done, none current.
  const offline = current === OFFLINE_STEP
  const at =
    current === 'confirmation'
      ? steps.length
      : offline
        ? steps.findIndex((slug) => ORDER_STEPS.includes(slug))
        : steps.indexOf(current)
  return steps.map((slug, i) =>
    offline && i >= at
      ? {
          label: x.say(`inv.journey.step.${slug}` as MessageKey),
          state: 'na',
          // An advised order goes on with the adviser (D1 v217 `Rail`, `nameta`).
          meta: x.say(advisedRail(flow) ? 'inv.journey.step.adviser' : 'inv.journey.step.team'),
        }
      : {
          label: x.say(`inv.journey.step.${slug}` as MessageKey),
          state: i < at ? 'done' : i === at ? 'current' : 'todo',
          // Held with the adviser, the steps before lead back here: they are not links.
          href:
            i < at && !(offline && advisedRail(flow)) ? `${baseOf(id, flow)}/${slug}` : undefined,
        },
  )
}

export const nextOf = (id: string, slug: StepSlug, flow: Flow = 'retour') => {
  const steps = stepsOf(flow)
  const i = steps.indexOf(slug)
  const after = steps[i + 1]
  if (after) return `${baseOf(id, flow)}/${after}`
  // The file sent on its own goes back to the home (D1 v201 `AccueilDossierEnvoye`).
  return flow === 'dossier' ? '/' : `/souscrire/${id}/confirmation`
}

export function journeyTexts(x: Texts, flow: Flow = 'retour'): JourneyTexts {
  return {
    railTitle: x.say(flow === 'dossier' ? 'inv.journey.rail.dossier' : 'inv.journey.rail'),
    railLabel: x.say('inv.journey.rail.label'),
    later: x.say('inv.journey.later'),
    mobile: x.say('inv.journey.mobile'),
    next: x.say('inv.journey.next'),
    handoverTitle: x.say('inv.journey.handover.title'),
    handoverBody: x.say('inv.journey.handover.body'),
    close: x.say('inv.close'),
  }
}

/**
 * « Enregistré à … » of a step (D1, each step's head): the last thing saved on the order, its own
 * update or the latest declaration accepted, whichever is later.
 */
export function savedAt(
  sub: Pick<Subscription, 'updatedAt' | 'declarationsAccepted' | 'kidOpenedAt'>,
  x: Texts,
): string {
  const times = [
    sub.updatedAt,
    sub.kidOpenedAt,
    ...(sub.declarationsAccepted ?? []).map((d) => d.acceptedAt),
  ].filter(Boolean) as string[]
  return x.hour(times.sort().at(-1) as string)
}

/**
 * Where a client who stopped in the journey picks it up (D1 v178 `SuiviDirect`, « Reprenez là où
 * vous vous êtes arrêtée »): `core` keeps no step, so the first one the order shows undone. Its
 * signature once completed; a declaration accepted puts them at the declarations, the key information opened at the amount,
 * nothing yet at their information.
 */
export function resumeAt(
  sub: Pick<Subscription, 'status' | 'declarationsAccepted' | 'kidOpenedAt'>,
): StepSlug {
  // Completed, the order waits for its signature (`core`: `complete` gives `awaiting_signature`).
  if (sub.status === 'awaiting_signature') return 'signature'
  if ((sub.declarationsAccepted ?? []).length > 0) return 'declarations'
  return sub.kidOpenedAt ? 'montant' : 'informations'
}

/**
 * A step reached for one block (« Corriger mon adresse » on an item asked, « ce seul bloc », D1
 * suite v11 `DossierDemande`): the rail shows where she is and links to no other step.
 */
export const oneBlock = (steps: JourneyStep[], back: string | null | undefined): JourneyStep[] =>
  back ? steps.map(({ href: _, ...step }) => step) : steps
