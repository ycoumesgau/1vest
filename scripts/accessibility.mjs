#!/usr/bin/env node
/**
 * The automated accessibility test: axe-core in Chromium (Playwright) on the kit's gallery and
 * on the pages the portals serve, against axe's rules of WCAG 2.2 A and AA (not its experimental ones).
 *
 *   node scripts/accessibility.mjs                after the builds of the full level (group "build")
 *   node scripts/accessibility.mjs --shard=2/3    the second of three shards of the pages (CI)
 *
 * Pages are audited a few at a time (`--concurrency=N`, 3 by default): most of a page's time is
 * spent waiting for its network to settle, not computing.
 *
 * It reads `tests/accessibility/known.json`: a violation already known, with its issue and its
 * expiry date (AGENTS.md, rule 4). It fails on a violation that is not known, on a known one
 * past its date, and on a known one that no longer occurs on every page it names (so that the
 * list never outlives the fix, nor covers a page where the defect is absent). It writes the
 * violations and the results a person must review to `.accessibility/report.json` and
 * `.accessibility/report.md`, adds the report to the job's summary in CI, and prints the summary.
 *
 * What it measures is what a machine can decide: part of RGAA's criteria, in part. A
 * conformity level (« non conforme », « partiellement », « totalement conforme ») comes from an
 * assessment of all of RGAA's criteria on a sample of pages (a self-assessment is admitted, owed at
 * the end of the build: #53); this test does not give one.
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BACKOFFICE_IDS, BACKOFFICE_RECORDS } from './accessibility-backoffice.mjs'
import { SCREENING_AT, SCREENING_HOLDER } from './accessibility-backoffice-screening.mjs'
import { OWNERS_GAP_ID } from './accessibility-backoffice-registers.mjs'
import { GROUP_ENDED, GROUP_INVITATION } from './accessibility-backoffice-groups.mjs'
import {
  AUDIT_RUN,
  FILE_TOKEN,
  SALES_TOKEN,
  startCore,
  TOKEN,
  UPDATE_TOKEN,
} from './accessibility-core.mjs'
import {
  filingPath,
  INVESTOR_IDS,
  investorPath,
  retailPath,
  updatePath,
} from './accessibility-investor.mjs'
import {
  AUDIT_COMPANY,
  AUDIT_IDS as PARTNER_IDS,
  AUDIT_STEPS as PARTNER_STEPS,
} from './accessibility-partner.mjs'
import { parseShard } from './verify.mjs'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
/**
 * The WCAG levels axe checks (its rules out of the experimental set): RGAA 4.1 rests on WCAG 2.1
 * AA; 2.2 AA is its successor. A structure test holds the list.
 */
export const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
export const VIEWPORTS = {
  desktop: { width: 1280, height: 900 },
  phone: { width: 390, height: 844 },
}
/** Every portal: the apps of the workspace but `core` (a structure test holds it). */
export const PORTALS = ['investor', 'partner', 'backoffice']
/**
 * The routes each portal serves, audited in every theme at both widths. A structure test holds
 * them against each portal's `page.tsx` files, so a new screen joins the audit when it is built.
 */
const SHARED = [
  '/',
  '/notifications',
  '/profil',
  '/profil/securite',
  '/connexion',
  '/connexion/code',
  '/auth/link',
  '/aide-connexion',
  '/mentions-legales',
  '/donnees-personnelles',
  '/accessibilite',
  '/a-propos',
]
export const ROUTES = {
  investor: [
    ...SHARED,
    '/confidentialite',
    '/application',
    '/inscription',
    '/invitation',
    '/invitation/code',
    '/bienvenue',
    // MOB-06 (#375 step 7): the page a capture link's QR code opens on the phone, no session.
    '/capture/[token]',
    // The demonstration's home page: `1vest.app` rewrites `/` to it (next.config.ts).
    '/demo',
    // « Ce que j'ai vu » (PRD 50, DL-12), served on the home's host too.
    '/parcours/vu',
    '/portefeuille',
    '/portefeuille/operations',
    '/portefeuille/calendrier',
    '/portefeuille/calendrier/[id]',
    '/portefeuille/transparence',
    '/profil/dossier',
    '/profil/dossier/mise-a-jour',
    // « Répondre à une demande » on her file (#934, D1 suite v11 `DossierDemande`).
    '/profil/dossier/demandes/[id]',
    // « Dossier de la société » read by its representative, and its signature (#1247, D1 (suite)
    // v64 `SocieteDossier`, `SocieteSigner`).
    '/profil/societes/[holderId]',
    '/profil/societes/[holderId]/signer',
    '/profil/conseiller',
    // « Écrire à mon conseiller » (#1258, D1 suite v66 `EcrireConseiller`).
    '/profil/conseiller/ecrire',
    // INV-105 « Aide et contact » (#573, D1 v239 `AideContact`, #396).
    '/profil/aide',
    // INV-03 « Un conseiller vous invite » (#253): her firm's invitation, else « Mon conseiller ».
    '/conseiller',
    '/profil/informations-legales',
    '/portefeuille/[id]',
    // INV-26 (#439 step 2): her request on her direct units, and a request received.
    '/portefeuille/[id]/rachat',
    '/portefeuille/rachats/[id]',
    '/engagements',
    // INV-21 of one entity's line in one fund (#573, step 2c, D1 v257 `PositionInstit`).
    '/engagements/[entite]/[fonds]',
    // INV-60 « Entité qui souscrit » (#573, step 3a, D1 v236 `Vehicule`), the tunnel's phase 1.
    '/engagement/[id]/entite',
    // INV-61 « Dossier de l'entité » (#573 phase 2, D1 v269 `DossierEntite`), the tunnel's phase 2.
    '/engagement/[id]/dossier',
    // INV-62 « Identité de l'entité » (#573 phase 2, D1 v269 `IdentiteEntite`), a section of it.
    '/engagement/[id]/dossier/identite',
    '/engagement/[id]/dossier/personnes',
    // INV-63 « Détention et contrôle » (D1 v269 `Detention`), a section of it.
    '/engagement/[id]/dossier/detention',
    // INV-65 « Auto-certification fiscale » (D1 v269 `Fiscalite`), and its form signed.
    '/engagement/[id]/dossier/fiscalite',
    '/engagement/[id]/dossier/fiscalite/signer',
    // INV-66 « Origine des fonds et compte » (D1 v269 `OrigineFonds`), a section of it.
    '/engagement/[id]/dossier/origine',
    // INV-61 to INV-66 outside any order, in the space (#1176, D1 (suite) v61 `DossierEntiteHorsSouscription`).
    '/entites/[holderId]/dossier',
    '/entites/[holderId]/dossier/identite',
    '/entites/[holderId]/dossier/personnes',
    '/entites/[holderId]/dossier/fiscalite',
    '/entites/[holderId]/dossier/fiscalite/signer',
    '/entites/[holderId]/dossier/origine',
    '/entites/[holderId]/dossier/detention',
    // INV-67 « Engagement » (#582, D1 v248 `Engagement`), the tunnel's phase 3.
    '/engagement/[id]/engagement',
    // INV-68 « Récapitulatif et signatures » (#573, D1 v269 `SignaturesEntite`), phases 4 and 5.
    '/engagement/[id]/signatures',
    // INV-03 after an LP's answer (#573, step 3a, D1 v252 `InvitationEtats`).
    '/invitation/reponse',
    // INV-70 « Vue du groupe » (#573, step 2b).
    '/groupe',
    '/engagements/calendrier',
    '/engagements/calendrier/[id]',
    // INV-29 « Assemblées et votes » and INV-28 « Consultation des investisseurs » (#147, D1 v269).
    '/engagements/assemblees',
    '/engagements/assemblees/[id]',
    '/souscrire',
    '/souscrire/fonds/[id]',
    '/souscrire/[id]/informations',
    '/souscrire/[id]/avant-de-commencer',
    '/souscrire/[id]/identite',
    '/souscrire/[id]/coordonnees',
    '/souscrire/[id]/situation',
    '/souscrire/[id]/residence-fiscale',
    '/souscrire/[id]/banque',
    '/souscrire/[id]/test',
    '/souscrire/[id]/recapitulatif',
    '/souscrire/[id]/dossier-envoye',
    '/souscrire/[id]/avec-votre-conseiller',
    '/dossier/avant-de-commencer',
    '/dossier/identite',
    '/dossier/coordonnees',
    '/dossier/situation',
    '/dossier/residence-fiscale',
    '/dossier/banque',
    '/dossier/recapitulatif',
    '/souscrire/[id]/fonds',
    '/souscrire/[id]/fonds/autre-situation',
    '/souscrire/[id]/montant',
    '/souscrire/[id]/declarations',
    '/souscrire/[id]/signature',
    '/souscrire/[id]/confirmation',
    '/souscriptions',
    '/souscriptions/[id]',
    '/souscriptions/[id]/reglement',
    '/souscriptions/[id]/demandes/[requestId]',
    '/documents',
    '/documents/[id]',
    '/assistante',
    // INV-91's call (#395): with no call under way, the page sends back to the assistant's.
    '/assistante/video',
    '/equipe',
    // INV-71 « Entités » and an entity's update (#146, D1 v249 `Entites`, `EntitesMiseAJour`).
    '/entites',
    '/entites/[holderId]/mise-a-jour',
    // Where the QR code's address sends a link that leads nowhere (D1 v246, #540 state 4): a 404.
    '/flux-agenda/code',
  ],
  partner: [
    ...SHARED,
    // PAR-03 « Inscription du cabinet » (#575, D2 v172), signed out, its three steps.
    '/inscription',
    '/clients',
    '/clients/mises-a-jour',
    '/clients/[id]',
    '/clients/[id]/portefeuille',
    '/clients/[id]/souscriptions',
    '/clients/[id]/dossier',
    '/clients/[id]/documents',
    '/clients/[id]/messages',
    '/clients/[id]/activite',
    '/clients/nouveau',
    '/clients/relations/[id]',
    '/clients/foyers/[id]',
    '/clients/foyers/[id]/portefeuille',
    '/clients/foyers/[id]/souscriptions',
    '/clients/foyers/[id]/dossiers',
    '/clients/foyers/[id]/documents',
    '/clients/foyers/[id]/activite',
    '/clients/[id]/remplir/[step]',
    '/clients/[id]/rachat',
    // PAR-22 « Ajouter une société » (#1245, D2 v198): its search, its steps, the sent state.
    '/clients/[id]/societe',
    '/clients/[id]/societe/[company]/[step]',
    '/clients/[id]/societe/[company]/envoye',
    '/souscriptions',
    '/souscriptions/nouvelle',
    '/souscriptions/[id]',
    '/souscriptions/[id]/client',
    '/souscriptions/[id]/montant',
    '/souscriptions/[id]/envoi',
    '/souscriptions/[id]/attestation',
    '/souscriptions/[id]/remplir',
    '/introuvable',
    '/indisponible',
    '/agenda',
    '/fonds',
    '/fonds/[id]',
    '/documents',
    '/cabinet',
    '/cabinet/remuneration',
    '/cabinet/remuneration/[id]',
    '/attestation/[year]',
    '/cabinet/personnalisation',
    // PAR-71 « Dossier de rendez-vous » (#437 step 3): a pack, and a new one for a client or a household.
    '/rendez-vous/[id]',
    '/rendez-vous/nouveau/client/[id]',
    '/rendez-vous/nouveau/foyer/[id]',
    '/assistante',
    '/aide',
    '/flux-agenda/code',
  ],
  backoffice: [
    ...SHARED,
    '/pilotage',
    '/souscriptions',
    '/souscriptions/inviter',
    '/souscriptions/[id]',
    '/souscriptions/[id]/demande',
    '/investisseurs',
    '/investisseurs/[id]',
    '/investisseurs/groupes/[id]',
    '/investisseurs/groupes/[id]/graphe',
    '/investisseurs/groupes/[id]/qui-voit-quoi',
    '/investisseurs/groupes/[id]/acces',
    '/conformite',
    '/conformite/revues',
    '/conformite/criblage',
    '/conformite/dossiers/[id]',
    '/conformite/dossiers/[id]/demande',
    '/conformite/entites/[id]',
    '/conformite/correspondances/[id]',
    '/mises-en-relation/[id]',
    '/demandes-de-contact/[id]',
    '/partenaires',
    '/partenaires/[id]',
    '/partenaires/[id]/convention',
    '/partenaires/[id]/conseillers',
    '/partenaires/[id]/clients',
    '/partenaires/[id]/souscriptions',
    '/partenaires/[id]/remuneration',
    '/partenaires/[id]/historique',
    '/partenaires/retrocessions',
    '/partenaires/retrocessions/[id]',
    '/partenaires/retrocessions/lancer',
    '/partenaires/attributions',
    '/fonds',
    '/fonds/[id]',
    '/fonds/[id]/rachats',
    '/fonds/[id]/valeurs-liquidatives',
    '/fonds/[id]/participations',
    '/fonds/[id]/participations/import',
    '/documents',
    '/documents/depot',
    '/operations',
    '/operations/centralisation',
    '/operations/echeances',
    '/operations/echeances/annoncer',
    '/operations/echeances/[id]',
    '/operations/rachats',
    '/operations/rachats/centraliser',
    '/administration',
    '/administration/utilisateurs-et-roles',
    '/administration/parametres/conformite',
    '/administration/parametres/file-de-travail',
    '/administration/parametres/remuneration',
    '/administration/integrations',
    '/administration/integrations/documentation-api',
    '/administration/journal-d-audit',
    '/administration/journal-des-e-mails',
    '/administration/demonstration',
    '/copilote',
  ],
}
/**
 * The routes whose page answers with another status than 200, audited in it all the same: the
 * page of a QR code's link that leads nowhere is a 404 (#541). Only this one: a route that fails
 * is not audited as one that means to.
 */
export const STATUS = { '/flux-agenda/code': 404 }
/**
 * The routes whose page sends the visitor elsewhere by design, audited where they land: INV-91's
 * call (#395) with no call under way goes back to the assistant's page, since a call opens only
 * on a click (the owner's rule). Only this one: any other page that sends elsewhere fails.
 */
export const LANDS = { '/assistante/video': '/assistante' }
/** The back office's pages of the sales side alone (BO-23), audited with its session. */
export const SALES_PAGES = ['/souscriptions/inviter']
/** The pages a visitor sees signed out (each portal's `(public)` group): audited with no session. */
export const SIGNED_OUT = [
  '/connexion',
  '/connexion/code',
  '/auth/link',
  '/inscription',
  '/invitation',
  '/invitation/code',
  '/capture/[token]',
  '/aide-connexion',
  '/mentions-legales',
  '/donnees-personnelles',
  '/accessibilite',
  '/a-propos',
  '/confidentialite',
  '/application',
]
/**
 * The id a route with an `[id]` is audited with, per portal (`accessibility-partner.mjs`,
 * `accessibility-backoffice.mjs`). The investor's routes carry more than one (`[requestId]`):
 * `investorPath` fills them all (`accessibility-investor.mjs`).
 */
const AUDIT_IDS = { backoffice: BACKOFFICE_IDS, partner: PARTNER_IDS }
/**
 * A route as the audit reaches it: an `[id]` (or PAR-62's `[year]`) replaced by the audit's object
 * of the portal.
 */
export function withId(app, route) {
  if (app === 'investor') return investorPath(route)
  const segment = /\[(id|year)\]/
  if (!segment.test(route)) return route
  const ids = AUDIT_IDS[app] ?? {}
  // A state listed in `AUDIT_STATES` brings its own query: the route is matched without it.
  const [bare, state] = route.split('?')
  const key = Object.keys(ids)
    .filter((k) => bare === k || bare.startsWith(`${k}/`))
    .sort((a, b) => b.length - a.length)[0]
  if (!key) return route
  // An id may carry the query its page needs (BO-43 reads its file from `?dossier=`).
  const [id, query] = ids[key].split('?')
  // PAR-22's routes name the client's company beside the client (`[company]`).
  const path = bare.replace(segment, id).replace('[company]', AUDIT_COMPANY)
  const all = [query, state].filter(Boolean).join('&')
  return all ? `${path}?${all}` : path
}
/**
 * A route with a `[step]` (PAR-24's steps) is audited at each of its steps: one page per step
 * named in `AUDIT_STEPS`.
 */
export function stepsOf(app, route) {
  // A route audited on other records too: each one, its id in place (`AUDIT_RECORDS`).
  const records = (AUDIT_RECORDS[app]?.[route] ?? []).map((id) => route.replace(/\[id\]/, id))
  // A route whose state its query chooses is audited bare and in each state listed.
  const states = AUDIT_STATES[app]?.[route]
  if (states) return [route, ...states.map((query) => `${route}?${query}`), ...records]
  if (records.length) return [route, ...records]
  if (!route.includes('[step]')) return [route]
  const steps = app === 'partner' ? PARTNER_STEPS[route] : undefined
  // A route by step that names none would be audited zero times: it fails instead.
  if (!steps?.length) throw new Error(`accessibility: no steps listed for ${app} ${route}`)
  return steps.map((step) => route.replace('[step]', step))
}
const routeId = (route) =>
  route === '/'
    ? 'home'
    : route
        .slice(1)
        .replaceAll('/', '-')
        .replace(/\[(\w+)\]/g, '$1')
        .replace(/[?=&]/g, '-')
/** The other records a dynamic route is audited on: BO-41 on an update (#574). */
const AUDIT_RECORDS = { backoffice: BACKOFFICE_RECORDS }
/**
 * The states a route's query opens, audited beside the bare route: BO-84's launch shows its
 * preview and its issue form once a quarter is chosen (`?trimestre=`); BO-63 opens a line or
 * the addition; BO-82's event, its cancellation dialog (`?annuler=1`); BO-80, its payments to
 * send (`?sens=envoyer`).
 */
const AUDIT_STATES = {
  backoffice: {
    // BO-44 (#574): « Relancer un criblage », its search, a holder chosen, its result, a failure.
    '/conformite/criblage': [
      'relancer=1',
      `relancer=1&titulaire=${SCREENING_HOLDER}`,
      `relancer=1&titulaire=${SCREENING_HOLDER}&criblage=${SCREENING_AT}`,
      `relancer=1&titulaire=${SCREENING_HOLDER}&echec=timeout`,
    ],
    '/partenaires/retrocessions/lancer': ['trimestre=2026-07-01'],
    // BO-70 « Déposer un document » and BO-71's first two steps (#437 step 4, #867).
    '/documents': ['deposer=1'],
    '/documents/depot': ['etape=1', 'etape=2'],
    // BO-42 (lot 6, D3 v187): « Clore le point » on the beneficial owners.
    '/conformite/entites/[id]': [`clore=${OWNERS_GAP_ID}`],
    // BO-32 (lot 6, D3 v174): the record's other tabs, the contact taken back (v226 3); BO-34:
    // « Inviter », « Révoquer » an invitation, and « Qui voit quoi » for an ended access (v226
    // states 1, 6).
    '/investisseurs/groupes/[id]': [
      'onglet=entites',
      'onglet=souscriptions',
      'onglet=salesforce',
      'onglet=historique',
      'fait=grp.changed&modifie=g-malaret',
      'onglet=salesforce&fait=grp.contact.reset',
      'onglet=salesforce&fait=grp.contact.saved',
    ],
    '/investisseurs/groupes/[id]/acces': [
      'action=invite',
      `invitation=${GROUP_INVITATION}&action=revoke`,
    ],
    '/investisseurs/groupes/[id]/qui-voit-quoi': [`personne=${GROUP_ENDED}`],
    // BO-63 (#437): the table, a line open in « Corriger », « Ajouter une participation », and
    // the confirmation that deletes a line added by hand (D3 v154).
    '/fonds/[id]/participations': [
      'ligne=4b2e8c1a-63d0-4f7a-9e15-2c8a7d3b6f01',
      'ajouter=1',
      'ligne=4b2e8c1a-63d0-4f7a-9e15-2c8a7d3b6f04&supprimer=1',
    ],
    // BO-61 (#572): « Ajouter une part ».
    '/fonds/[id]': ['ajouter=1'],
    // BO-51 (#572, step 3f): a filter that keeps no client, « Parts émises ».
    '/partenaires/[id]/clients': ['q=Introuvable'],
    '/partenaires/[id]/souscriptions': ['statut=emises'],
    // BO-51 (#572, step 3b): « Vérifier le compte », and a result that keeps one household.
    '/partenaires/[id]/remuneration': [
      'compte=1',
      'resultat=offered_no_answer',
      // Step 3d: « Contrôler par sondage »'s panel, and « Réponse du cabinet ».
      'controler=1',
      'reponse=home-1',
      'demande=home-4',
      'fait=firm.spot_check_closed',
    ],
    // BO-82 and BO-80 (#439): an event's cancellation dialog, the payments to send.
    '/operations/echeances/[id]': ['annuler=1'],
    '/operations': ['sens=envoyer'],
    // BO-83 (#439): the run's « Activer le plafond ».
    '/operations/rachats/centraliser': ['plafond=1'],
    // BO-85 (#575): a holding's history, « Changer le cabinet », « Attribuer », « Sans cabinet ».
    '/partenaires/attributions': [
      'detention=845c9315-e0c9-4e43-a084-9874f07ab426.1d0f69f3-89f9-41f6-a43f-5ed6931fb23a',
      'changer=1',
      'attribuer=t.7c1e5a90-3b2d-4f6e-8a1c-5d9e0f2b3a71',
      'sans=c.6b1f0d2e-4a3c-4e8b-9d7f-2c5a1e3b4f60.1d0f69f3-89f9-41f6-a43f-5ed6931fb23a.e5a7c9d1-0000-4000-8000-000000000005',
    ],
    // BO-90 « Modifier » (D3 v167, #675), on her own account: « Administration » locked.
    '/administration/utilisateurs-et-roles': ['modifier=user-staff-admin'],
    // BO-93 « Resynchroniser » (D3 v226 `BO-93-integrations-etats`): asked, the day's limit, refused.
    '/administration/integrations': [
      'fait=resync',
      'erreur=limit',
      'erreur=failed',
      'lien=push&fait=resync&n=2',
      'lien=screening&fait=resync&n=1&reste=2',
      'lien=register&erreur=provider_unavailable',
    ],
    // BO-93 « Documentation de l'API »: one family, and a word no route holds (no route matches).
    '/administration/integrations/documentation-api': ['famille=access', 'route=aucune'],
    // BO-94 « Rémunération » (#572, step 3d, D3 v202): saved, and a refused value.
    '/administration/parametres/remuneration': [
      'fait=spot_settings.saved',
      'erreur=invalid.horizonDays.at_least_default',
    ],
    // BO-94 « Conformité » (D3 v189, #574): a factor's panel, the lists' panels, a toast.
    '/administration/parametres/conformite': [
      'facteur=country',
      'liste=pays',
      'liste=secteurs',
      'fait=factor.saved',
      // Its second part (D3 v189-v190): a reason's text, a dated piece and the identity card, a
      // shareable reason added and changed, « Retirer … ? ».
      'motif=illegible',
      'validite=bills',
      'validite=identity',
      'partageable=nouveau',
      'partageable=Dossier%20incomplet',
      'retirer=R%C3%A9sidence%20hors%20du%20p%C3%A9rim%C3%A8tre',
    ],
  },
  partner: {
    // PAR-31 by the client's company (D2 v211 `PAR-31-etats`, #1245): its card chosen, the banner.
    '/souscriptions/nouvelle': [`client=holder-audit&souscripteur=${AUDIT_COMPANY}`],
    // A sampling request answered (#572 step 3d, D2 v194 9 c): its toast.
    '/clients/foyers/[id]': ['envoye=document'],
    // PAR-27 « Mois » (#439, #479): the calendar of the clients' dates.
    '/agenda': ['vue=mois'],
    '/inscription': ['etape=2', 'etape=3'],
    // PAR-26 « Aider le client » on a file review, refused, and the toast after its sending (#574).
    '/clients/mises-a-jour': [
      'aider=5e7a0c41-2b3d-4e5f-8a6b-7c8d9e0f1c04',
      'aider=5e7a0c41-2b3d-4e5f-8a6b-7c8d9e0f1c04&echec=1',
      'envoye=5e7a0c41-2b3d-4e5f-8a6b-7c8d9e0f1c04',
      // On an identity piece, reopened from the adviser's draft (D2 v184 `PAR-26-aide` 18 e).
      'aider=5e7a0c41-2b3d-4e5f-8a6b-7c8d9e0f1c02',
    ],
  },
  investor: {
    // « Ajouter à mon agenda » as a page (#439 step 1c, #541), from either calendar.
    '/portefeuille/calendrier': ['agenda=1'],
    '/engagements/calendrier': ['agenda=1'],
    // A step of a guided journey (PRD 50, DL-04 to DL-07, G3): the banner's row, the frame, the
    // card, the bubble, on X1's second step, the run marked by its cookie (`AUDIT_RUN`).
    '/portefeuille': ['parcours=X1'],
  },
}
/**
 * The themes. The gallery takes one in its address; a portal follows the visitor's preference,
 * so its context emulates it (the kit's tokens: `prefers-color-scheme`, `prefers-contrast`).
 */
export const THEMES = {
  light: { colorScheme: 'light', contrast: 'no-preference' },
  dark: { colorScheme: 'dark', contrast: 'no-preference' },
  contrast: { colorScheme: 'light', contrast: 'more' },
}
const GALLERY = join(ROOT, 'packages/ui/dist/gallery')
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
}

/**
 * The pages to audit: every theme, language and width of the gallery, which holds every
 * component of the kit; each portal's pages in every theme at both widths.
 */
export function pagesFor(galleryUrl, portalUrls) {
  const pages = []
  for (const theme of Object.keys(THEMES)) {
    for (const lang of ['fr', 'en']) {
      for (const width of Object.keys(VIEWPORTS)) {
        pages.push({
          id: `gallery/${theme}/${lang}/${width}`,
          url: `${galleryUrl}/#theme=${theme}&lang=${lang}&width=${width}`,
          viewport: width,
          gallery: { theme, lang },
        })
      }
    }
  }
  for (const [app, url] of Object.entries(portalUrls)) {
    for (const route of (ROUTES[app] ?? []).flatMap((r) => stepsOf(app, r))) {
      for (const theme of Object.keys(THEMES)) {
        for (const width of Object.keys(VIEWPORTS)) {
          pages.push({
            id: `${app}/${routeId(route)}/${theme}/${width}`,
            viewport: width,
            theme,
            ...portalPage(url, withId(app, route)),
          })
        }
      }
    }
  }
  return pages
}

/**
 * How a portal's route is reached in the state it draws: a signed-in page with the session's
 * cookie; the code's step with the address of the first step; the e-mail's link with a token.
 */
export function portalPage(url, route) {
  // A route may carry its own query (INV-03's landing, its token): signed out by its path.
  const path = route.split('?')[0]
  const cookies = SIGNED_OUT.includes(path)
    ? path === '/connexion/code'
      ? [{ name: 'iv_signin', value: 'audit@example.test', url }]
      : path === '/invitation/code'
        ? [{ name: 'iv_invitation', value: INVESTOR_IDS.invitation, url }]
        : []
    : // The file on its own, and the direct order's steps, belong to a client whose file is
      // still to make (D1 v201): her own session, not the advised client's. INV-106, a client's
      // whose update is open.
      [
        {
          name: 'iv_session',
          value: filingPath(path)
            ? FILE_TOKEN
            : updatePath(path) || retailPath(path)
              ? UPDATE_TOKEN
              : SALES_PAGES.includes(path)
                ? SALES_TOKEN
                : TOKEN,
          url,
        },
      ]
  // A page in a journey: the run this browser plays on this application (G3).
  if (route.includes('parcours=')) cookies.push({ name: 'iv_journey_run', value: AUDIT_RUN, url })
  if (route === '/auth/link') return { url: `${url}${route}?token=audit`, cookies }
  const status = STATUS[path]
  const lands = LANDS[path]
  return {
    url: `${url}${route}`,
    cookies,
    ...(status ? { status } : {}),
    ...(lands ? { lands } : {}),
  }
}

/** What a page shows once loaded, read in the page: its theme, language and content. */
export const readState = () => ({
  dataTheme: document.documentElement.dataset.theme ?? null,
  lang: document.documentElement.lang,
  dark: matchMedia('(prefers-color-scheme: dark)').matches,
  contrast: matchMedia('(prefers-contrast: more)').matches,
  content: (document.querySelector('main')?.textContent ?? '').trim().length,
})

/**
 * Why a page is not in the state its id names, or null: the gallery in its theme and language,
 * a portal under the emulated preference, and a main region with content on every page. Axe on
 * a blank or unthemed page would pass, and prove nothing.
 */
export function wrongState(page, state, errors = []) {
  if (errors.length) return `script errors: ${errors.join('; ')}`
  if (!state.content) return 'no content in <main>'
  if (page.gallery) {
    if (state.dataTheme !== page.gallery.theme) return `theme ${state.dataTheme}, not ${page.gallery.theme}`
    if (state.lang !== page.gallery.lang) return `language ${state.lang}, not ${page.gallery.lang}`
  }
  if (page.theme) {
    const want = THEMES[page.theme]
    if (state.dark !== (want.colorScheme === 'dark')) return `colour scheme not ${want.colorScheme}`
    if (state.contrast !== (want.contrast === 'more')) return `contrast preference not ${want.contrast}`
  }
  return null
}

/**
 * Whether a page answered otherwise than it should: a success (2xx), or exactly the status its
 * route declares (`STATUS`), and nothing else for that route.
 */
export const wrongStatus = (page, status) =>
  page.status ? status !== page.status : !(status >= 200 && status < 300)

/** One finding per rule, element and page: axe's results of one page, flattened. */
export const findingsOf = (pageId, items) =>
  items.flatMap((v) =>
    v.nodes.map((n) => ({
      page: pageId,
      rule: v.id,
      impact: v.impact,
      target: n.target.join(' '),
    })),
  )

// Does a page id match a known entry's `page`? The pattern names every segment of the id, and
// `*` stands for any one: `gallery/*/*/phone` is the gallery at phone width, in every theme and
// language.
export const matches = (pattern, pageId) => {
  const want = (pattern ?? '').split('/')
  const have = pageId.split('/')
  return want.length === have.length && want.every((w, i) => w === '*' || w === have[i])
}

const covers = (known, finding) =>
  known.rule === finding.rule && known.target === finding.target && matches(known.page, finding.page)

/** A known entry is allowed for 31 days at most: past that, it is a rule, not an exception. */
export const MAX_DAYS = 31
const isDate = (d) =>
  typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) &&
  new Date(`${d}T00:00:00Z`).toISOString().startsWith(d)
const daysAfter = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/**
 * The verdict: the findings not known; the known entries past their date, without a real date,
 * or dated more than `MAX_DAYS` ahead; and the known entries
 * stale, that is absent from one of the audited pages they name (`pages`: the ids audited).
 * `today` is a `YYYY-MM-DD` date. A shard audits part of the pages: `all` is every page of the
 * run, so that an entry naming no page at all is stale in every shard, and one naming pages of
 * another shard only is judged there.
 */
export function judge(findings, known, today, pages, all = pages) {
  const unknown = findings.filter((f) => !known.some((k) => covers(k, f)))
  const expired = known.filter((k) => !isDate(k.expires) || k.expires < today || k.expires > daysAfter(today, MAX_DAYS))
  const stale = known.filter((k) => {
    if (!all.some((id) => matches(k.page, id))) return true
    const named = pages.filter((id) => matches(k.page, id))
    return named.some((id) => !findings.some((f) => f.page === id && covers(k, f)))
  })
  return { unknown, expired, stale, ok: unknown.length + expired.length + stale.length === 0 }
}

/** The pages of one shard (`{ index, count }`, from 1): every count-th page, so each shard gets every kind. */
export const shardOf = (pages, shard) => (shard ? pages.filter((_, i) => i % shard.count === shard.index - 1) : pages)

/**
 * The pages of a run: all of them, and those of its shard. A shard with no page is refused: it
 * would pass having audited nothing.
 */
export function pagesOfRun(galleryUrl, portalUrls, shard) {
  const all = pagesFor(galleryUrl, portalUrls)
  const pages = shardOf(all, shard)
  if (pages.length === 0) throw new Error(`accessibility: shard ${shard.index}/${shard.count} holds no page of ${all.length}`)
  return { all, pages }
}

/** The verdict of a run (`pagesOfRun`): on the pages of its shard, against every page of the run. */
export const judgeRun = (findings, known, today, run) =>
  judge(
    findings,
    known,
    today,
    run.pages.map((p) => p.id),
    run.all.map((p) => p.id),
  )

/**
 * `work` on every item, `count` at a time; the results in the order of the items. The first
 * failure stops the items not yet started, and is thrown once those in flight end.
 */
export async function pool(items, count, work) {
  const results = new Array(items.length)
  let next = 0
  let failed = null
  const worker = async () => {
    while (!failed && next < items.length) {
      const at = next++
      try {
        results[at] = await work(items[at])
      } catch (error) {
        failed ??= { error }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(count, items.length) }, worker))
  if (failed) throw failed.error
  return results
}

/** `--name=value` from the command line, or null. */
const option = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null

/** The numbers of a run, for the log and the report. */
export function summarise(results, findings, toReview) {
  const impacts = {}
  for (const f of findings) impacts[f.impact] = (impacts[f.impact] ?? 0) + 1
  const rules = new Set()
  const failed = new Set()
  for (const r of results) {
    for (const p of [...r.passes, ...r.incomplete]) rules.add(p)
    for (const v of r.violations) {
      rules.add(v)
      failed.add(v)
    }
  }
  return {
    pages: results.length,
    rulesApplied: rules.size,
    rulesFailed: [...failed].sort(),
    findings: findings.length,
    byImpact: impacts,
    toReviewByHand: toReview.length,
  }
}

function serveGallery() {
  const server = createServer(async (req, res) => {
    let path
    try {
      path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
    } catch {
      res.writeHead(400).end()
      return
    }
    const file = path === '/' ? 'index.html' : path.replace(/^\/+/, '')
    const full = resolve(GALLERY, file)
    if (!full.startsWith(GALLERY + sep)) {
      res.writeHead(403).end()
      return
    }
    try {
      const body = await readFile(full)
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)))
}

/** A port no one listens on now, from the system. */
const freePort = () =>
  new Promise((done, fail) => {
    const probe = createNetServer()
    probe.once('error', fail)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => done(port))
    })
  })

/** The servers this run started, stopped on every way out of it. */
const children = new Set()
const stopAll = () => {
  for (const child of children) if (child.exitCode === null) child.kill()
}
process.on('exit', stopAll)
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    stopAll()
    process.exit(1)
  })
}

/**
 * Starts a portal's production build. It is ready when its home answers 2xx with this
 * worktree's build id in the page, so another server on the port, or an older build, is never
 * the one audited.
 */
async function startPortal(app, port, env) {
  const buildId = readFileSync(join(ROOT, 'apps', app, '.next/BUILD_ID'), 'utf8').trim()
  const child = spawn('pnpm', ['--filter', `@1vest/${app}`, 'exec', 'next', 'start', '-p', String(port), '-H', '127.0.0.1'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...env, NODE_ENV: 'production' },
  })
  children.add(child)
  let log = ''
  child.stdout.on('data', (d) => {
    log += d
  })
  child.stderr.on('data', (d) => {
    log += d
  })
  const url = `http://127.0.0.1:${port}`
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`${app} did not start:\n${log}`)
    const answer = await fetch(`${url}/`).then(
      async (res) => ({ ok: res.ok, html: await res.text() }),
      () => null,
    )
    if (child.exitCode !== null) throw new Error(`${app} did not start:\n${log}`)
    if (answer?.ok && answer.html.includes(buildId)) return { child, url }
    if (answer?.ok) throw new Error(`${app}: the server on port ${port} does not serve build ${buildId}`)
    await new Promise((r) => setTimeout(r, 500))
  }
  child.kill()
  throw new Error(`${app} did not answer within 60 seconds:\n${log}`)
}

async function main() {
  const shardText = option('shard')
  const shard = shardText ? parseShard(shardText) : null
  if (shardText && !shard) throw new Error(`accessibility: --shard=${shardText} is not a shard i/n`)
  const concurrency = Number(option('concurrency') ?? 3)
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('accessibility: --concurrency needs a whole number of at least 1')
  // `--list`: the ids of the pages this run audits, with nothing started (a structure test reads it).
  if (process.argv.includes('--list')) {
    const urls = Object.fromEntries(PORTALS.map((app) => [app, `http://${app}`]))
    process.stdout.write(`${JSON.stringify(pagesOfRun('http://gallery', urls, shard).pages.map((p) => p.id))}\n`)
    return
  }
  const { chromium } = await import('playwright')
  const { AxeBuilder } = await import('@axe-core/playwright')
  // The day in Paris, where the project's dates are written.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
  const known = JSON.parse(readFileSync(join(ROOT, 'tests/accessibility/known.json'), 'utf8')).known

  const build = spawn('pnpm', ['--filter', '@1vest/ui', 'run', 'gallery:build'], { cwd: ROOT, stdio: 'inherit' })
  const built = await new Promise((done) => build.on('exit', done))
  if (built !== 0) throw new Error('the gallery did not build')

  const gallery = await serveGallery()
  // The portals call a stand-in for `core`, with a key of this run, and know each other's address.
  const key = randomBytes(24).toString('hex')
  const core = await startCore(key)
  const ports = {}
  for (const app of PORTALS) ports[app] = await freePort()
  const env = {
    CORE_URL: `http://127.0.0.1:${core.address().port}`,
    PORTAL_KEY: key,
    ...Object.fromEntries(PORTALS.map((app) => [`${app.toUpperCase()}_URL`, `http://127.0.0.1:${ports[app]}`])),
  }
  const portals = []
  const browser = await chromium.launch()
  try {
    for (const app of PORTALS) portals.push([app, await startPortal(app, ports[app], env)])
    const alive = () => {
      for (const [app, p] of portals) {
        if (p.child.exitCode !== null || p.child.signalCode !== null) throw new Error(`${app} stopped during the run`)
      }
    }
    const { all, pages } = pagesOfRun(`http://127.0.0.1:${gallery.address().port}`, Object.fromEntries(portals.map(([app, p]) => [app, p.url])), shard)
    const auditPage = async (page) => {
      alive()
      const context = await browser.newContext({
        viewport: VIEWPORTS[page.viewport],
        ...(page.theme ? THEMES[page.theme] : {}),
        // Transitions settled before axe reads the colours: the same result on every run.
        reducedMotion: 'reduce',
      })
      if (page.cookies?.length) await context.addCookies(page.cookies)
      const tab = await context.newPage()
      const errors = []
      tab.on('pageerror', (error) => errors.push(error.message))
      const missedBefore = core.unanswered.length
      const res = await tab.goto(page.url, { waitUntil: 'networkidle' })
      if (wrongStatus(page, res?.status())) throw new Error(`${page.id}: ${res?.status()}`)
      // A page that sends elsewhere by design does it from the browser: waited for, not raced.
      if (page.lands) {
        await tab
          .waitForURL((u) => u.pathname === page.lands, { timeout: 15_000 })
          .catch(() => undefined)
        await tab.waitForLoadState('networkidle')
      }
      // A page that sent the visitor elsewhere (no session, a refused step) is not the one named.
      const landed = new URL(tab.url()).pathname
      if (page.cookies && landed !== (page.lands ?? new URL(page.url).pathname)) throw new Error(`${page.id}: redirected to ${landed}`)
      // Settled before reading: no transition in flight, the fonts loaded, two frames drawn.
      await tab.addStyleTag({
        content: '*,*::before,*::after{transition:none!important;animation:none!important}',
      })
      await tab.evaluate(async () => {
        await document.fonts.ready
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      })
      const wrong = wrongState(page, await tab.evaluate(readState), errors)
      if (wrong) throw new Error(`${page.id}: ${wrong}`)
      // A read the stand-in does not hold (a partner screen's, a file step's): the page would be audited empty.
      // Pages run a few at a time: a read missed now may be another page's, so all in flight are named.
      const missed = core.unanswered.slice(missedBefore)
      if (missed.length) throw new Error(`${page.id} (or a page audited with it: ${[...inFlight].join(', ')}): reads the stand-in does not answer: ${missed.join(', ')}`)
      const run = await new AxeBuilder({ page: tab }).withTags(TAGS).analyze()
      await context.close()
      return run
    }
    const inFlight = new Set()
    const audited = await pool(pages, concurrency, async (page) => {
      inFlight.add(page.id)
      try {
        return await auditPage(page)
      } finally {
        inFlight.delete(page.id)
      }
    })
    const results = []
    const findings = []
    const toReview = []
    pages.forEach((page, at) => {
      const run = audited[at]
      results.push({
        page: page.id,
        passes: run.passes.map((p) => p.id),
        violations: run.violations.map((v) => v.id),
        incomplete: run.incomplete.map((v) => v.id),
      })
      findings.push(...findingsOf(page.id, run.violations))
      toReview.push(...findingsOf(page.id, run.incomplete))
    })
    alive()
    const summary = summarise(results, findings, toReview)
    const verdict = judgeRun(findings, known, today, { all, pages })
    const markdown = report(today, summary, findings, toReview, verdict, shardText)
    mkdirSync(join(ROOT, '.accessibility'), { recursive: true })
    writeFileSync(join(ROOT, '.accessibility/report.json'), `${JSON.stringify({ date: today, tags: TAGS, summary, results, findings, toReview }, null, 2)}\n`)
    writeFileSync(join(ROOT, '.accessibility/report.md'), markdown)
    // In CI, the report is kept on the run's page (the job summary), with no action to pin.
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown)
    console.log(
      `accessibility${shardText ? ` (shard ${shardText}, ${all.length} pages in all)` : ''}: ${summary.pages} pages, ${summary.rulesApplied} rules applied, ${summary.findings} findings (${Object.entries(summary.byImpact)
        .map(([k, n]) => `${n} ${k}`)
        .join(', ') || 'none'}), ${summary.toReviewByHand} results for a person to review.`,
    )
    for (const f of verdict.unknown) console.error(`  new: ${f.rule} on ${f.target} (${f.page})`)
    for (const k of verdict.expired) console.error(`  past its date ${k.expires}: ${k.rule} on ${k.target} (#${k.issue})`)
    for (const k of verdict.stale) console.error(`  absent from a page it names (${k.page}), narrow or remove it in known.json: ${k.rule} on ${k.target}`)
    if (!verdict.ok) process.exitCode = 1
  } finally {
    await browser.close()
    gallery.close()
    core.close()
    stopAll()
  }
}

function report(today, summary, findings, toReview, verdict, shardText) {
  const row = (f) => `| ${f.page} | ${f.rule} | ${f.impact ?? ''} | \`${f.target.replaceAll('|', '\\|')}\` |`
  return [
    `# Automated accessibility test, ${today}${shardText ? `, shard ${shardText}` : ''}`,
    '',
    `Rules: axe-core, WCAG ${TAGS.join(', ')}. ${summary.pages} pages, ${summary.rulesApplied} rules applied.`,
    `Findings: ${summary.findings}. Results a person must review: ${summary.toReviewByHand}.`,
    '',
    `Verdict: ${verdict.ok ? 'pass' : 'fail'}. New: ${verdict.unknown.length}. Known and past their date: ${verdict.expired.length}. Known and absent from a page they name: ${verdict.stale.length}.`,
    '',
    '## Violations',
    '',
    '| Page | Rule | Impact | Element |',
    '| --- | --- | --- | --- |',
    ...findings.map(row),
    '',
    '## For a person to review',
    '',
    'What axe could not decide: each needs a person to judge it.',
    '',
    '| Page | Rule | Impact | Element |',
    '| --- | --- | --- | --- |',
    ...toReview.map(row),
    '',
  ].join('\n')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
