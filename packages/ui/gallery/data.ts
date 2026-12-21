/**
 * The gallery's data. People and firms are the seed's invented personas, the canvases' names
 * (screened on 2026-11-29, apps/core/src/domain/seed/personas.ts); fund names and the VCE 3 figures are as
 * published (funds.json: NAV of part A on 13/11/2026, minimum 20 000 €, weekly valuation). Every
 * other figure (amounts, fees, shares of a portfolio) is a visible example, not a fund's data.
 */
import type { Locale } from '@1vest/i18n'
import {
  type BuilderSection,
  type ChatMessage,
  type CheckLine,
  type Deal,
  type FlowPeriod,
  formatAmount,
  formatPercent,
  type GraphEdge,
  type GraphNode,
  type LinePoint,
  type Perimeter,
  type PersonaGroup,
  type QueueTask,
  type ReviewItem,
  type TeamMember,
  type ThreadMessage,
} from '../src'

export const people = {
  client: 'Camille Vasseur',
  adviser: 'Julien Abadie',
  adviserAdmin: 'Nadia Ferrand',
  sales: 'Grégoire Aubertin-Lesueur',
  middle: 'Sarah Benali',
  compliance: 'Isabelle Kerjean',
  compliance2: 'Thomas Lemaire-Dutour',
  lp: 'Paul Estève',
  lpAdmin: 'Hugo Castagné',
  signatory1: 'Élodie Marchetti',
  signatory2: 'Pierre-Yves Lannuzel',
}

export const firm = { name: 'Hélianthe Patrimoine', color: '#7a2e4d' }
export const entities = {
  vie: 'Quercine Vie',
  retraite: 'Quercine Retraite',
  ormelune: 'Ormelune Investissements',
}
export const iban = 'FR00 0000 0000 0000 0000 0000 000'

export const funds = {
  vce3: '1vest Capital Europe 3',
  vfc3: '1vest Founders Club 3',
  ambition: '1vest Momentum Europe 2026',
  vfo3: '1vest Flexible Opportunities 3',
  qfc: 'Qorval Founders Club',
}

export const perimeters: Perimeter[] = [
  { id: 'group', icon: 'graph', name: 'Groupe Quercine', sub: '2 entités', group: 'Groupe' },
  { id: 'vie', icon: 'entity', name: entities.vie, sub: 'SA · 3 souscriptions', group: 'Entités' },
  {
    id: 'retraite',
    icon: 'entity',
    name: entities.retraite,
    sub: 'SA · 1 souscription',
    group: 'Entités',
  },
]

/** Holders above, held below: the beneficial owner on top, the subscribing entity at the bottom. */
export const graphNodes: GraphNode[] = [
  {
    id: 'p',
    name: people.lpAdmin,
    kind: { icon: 'person', label: 'Personne physique' },
    level: 0,
    state: 'ubo',
  },
  {
    id: 'h',
    name: 'Groupe Quercine',
    kind: { icon: 'entity', label: 'SAS' },
    level: 1,
    state: 'ubo',
  },
  {
    id: 'v',
    name: entities.vie,
    kind: { icon: 'entity', label: 'SA' },
    level: 2,
    state: 'subject',
  },
  {
    id: 'r',
    name: entities.retraite,
    kind: { icon: 'entity', label: 'SA' },
    level: 2,
    state: 'proposed',
  },
]
export const graphEdges: GraphEdge[] = [
  { from: 'p', to: 'h', label: '41 %', state: 'ubo' },
  { from: 'h', to: 'v', label: '100 %', state: 'ubo' },
  { from: 'h', to: 'r', label: '62 %', state: 'proposed' },
]

export const team: TeamMember[] = [
  {
    id: 'm1',
    name: people.lpAdmin,
    title: 'Directeur financier',
    role: 'admin',
    scope: { icon: 'graph', label: 'Groupe Quercine' },
  },
  {
    id: 'm2',
    name: people.signatory1,
    title: 'Directrice générale',
    role: 'signatory',
    scope: { icon: 'entity', label: entities.vie },
  },
  {
    id: 'm3',
    name: people.signatory2,
    title: 'Contrôleur de gestion',
    role: 'preparer',
    scope: { icon: 'document', label: 'Une souscription' },
    until: '31/03/2027',
  },
]

export const checkLines: CheckLine[] = [
  { n: 1, label: 'Identité lue sur la pièce', source: 'Carte d’identité', result: 'ok' },
  {
    n: 2,
    label: 'Adresse de moins de trois mois',
    source: 'Justificatif de domicile',
    result: 'look',
  },
  {
    n: 3,
    label: 'Listes de sanctions et personnes exposées',
    source: 'OpenSanctions',
    result: 'ok',
  },
  {
    n: 4,
    label: 'Origine des fonds',
    source: 'Déclaration du client',
    result: 'block',
    block: { text: 'Le justificatif manque.' },
  },
]

export const reviewItems: ReviewItem[] = [
  { id: 'id', group: 'Identité', label: 'Carte d’identité', state: 'Lue', tone: 'ok' },
  {
    id: 'addr',
    group: 'Identité',
    label: 'Justificatif de domicile',
    state: 'À regarder',
    tone: 'wait',
  },
  { id: 'funds', group: 'Fonds', label: 'Origine des fonds', state: 'Manquant', tone: 'ko' },
]

export const deals: Deal[] = [
  {
    id: 'd1',
    name: people.client,
    fund: 'VCE 3',
    amount: '50 000 €',
    href: '#d1',
    age: '2 j',
    assignee: people.middle,
  },
  {
    id: 'd2',
    name: entities.ormelune,
    fund: 'VFC 3',
    amount: '250 000 €',
    href: '#d2',
    age: '5 j',
    assignee: people.compliance,
  },
]

export const tasks: QueueTask[] = [
  {
    id: 't1',
    task: 'Vérifier les pièces',
    subject: people.client,
    detail: 'VCE 3 · 50 000 €',
    age: '2 j',
    assignee: people.middle,
    mine: true,
    actions: null,
  },
  {
    id: 't2',
    task: 'Second regard',
    subject: entities.ormelune,
    detail: 'VFC 3 · 250 000 €',
    age: '6 j',
    assignee: people.compliance2,
    actions: null,
  },
]

export const thread: ThreadMessage[] = [
  {
    id: 'm1',
    who: people.middle,
    time: '10:12',
    body: 'Le justificatif de domicile date de plus de trois mois. Pouvez-vous en déposer un plus récent ?',
  },
  {
    id: 'm2',
    who: people.client,
    time: '11:40',
    mine: true,
    body: 'Voici une facture d’électricité d’octobre.',
    attachments: [{ name: 'facture-octobre.pdf', href: '#doc' }],
  },
]

export const chat: ChatMessage[] = [
  { id: 'q1', from: 'user', text: 'Quelle part de mon portefeuille est investie en Europe ?' },
  {
    id: 'a1',
    from: 'ai',
    paragraphs: [
      'Réponse d’exemple : d’après les rapports de vos fonds, environ 78 % de vos montants investis seraient en Europe.',
    ],
    sources: [
      { icon: 'document', label: 'Rapport VCE 3 (exemple)', href: '#r1' },
      { icon: 'document', label: 'Rapport VFO 3 (exemple)', href: '#r2' },
    ],
  },
  { id: 'a2', from: 'ai', typing: true },
]

export const sections: BuilderSection[] = [
  { id: 'cover', label: 'Page de garde', on: true },
  { id: 'holdings', label: 'Vos placements', on: true },
  { id: 'funds', label: 'Fiches des fonds', on: true },
  { id: 'risks', label: 'Risques', on: false },
]

/** The picker's sections (D0 v99): the open application first, then the others. */
export const personaGroups: PersonaGroup[] = [
  {
    id: 'investor',
    title: 'Espace investisseur',
    sub: 'Clients particuliers et investisseurs institutionnels',
    open: true,
    personas: [
      {
        id: 'client',
        name: people.client,
        role: 'Investisseuse, cliente d’un conseiller',
        story: 'Six fonds, dossier à jour.',
      },
    ],
  },
  {
    id: 'partner',
    title: 'Espace partenaires',
    sub: 'Conseillers et dirigeants de cabinet',
    personas: [
      {
        id: 'adviser',
        name: people.adviser,
        role: 'Conseiller, Hélianthe Patrimoine',
        story: 'Prépare la souscription d’un client.',
      },
    ],
  },
  {
    id: 'backoffice',
    title: 'Back-office',
    sub: 'Équipes de 1vest',
    personas: [
      {
        id: 'staff',
        name: people.middle,
        role: 'Middle office',
        story: 'Contrôle les dossiers et les paiements.',
      },
      {
        id: 'sales',
        name: people.sales,
        role: 'Ventes',
        story: 'Suit les souscriptions et les partenaires.',
      },
    ],
  },
]

export const flows: FlowPeriod[] = [
  { label: '2023', call: 30, dist: 0 },
  { label: '2024', call: 25, dist: 5 },
  { label: '2025', call: 20, dist: 12 },
  { label: '2026', call: 10, dist: 18 },
  { label: '2027', call: 5, dist: 22, planned: true },
]

/** A weekly line of example values, not a fund's published values. */
export const line: LinePoint[] = Array.from({ length: 26 }, (_, i) => {
  const date = new Date(Date.UTC(2026, 5, 5 + i * 7)).toISOString().slice(0, 10)
  return { date, value: 100 + i * 1.6 + Math.round(Math.sin(i / 2) * 30) / 10 }
})
export const lineB: LinePoint[] = line.map((p, i) => ({
  date: p.date,
  value: 100 + Math.floor(i / 4) * 4,
}))

/** Amounts in whole euros and shares in percent, as the screens write them. */
export const eur = (value: number, locale: Locale): string =>
  formatAmount(value, { locale, decimals: 0 })
export const pct = (value: number, locale: Locale, signed = false): string =>
  formatPercent(value, { locale, signed })
