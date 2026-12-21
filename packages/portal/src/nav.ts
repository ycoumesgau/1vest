import type { MessageKey } from '@1vest/i18n'
import type { IconName } from '@1vest/ui'
import type { Audience, Me } from './core'

/**
 * The menus of the three portals, as their reference frames draw them: D1 v169 `Navigation` and
 * `MNav` (investor, with the institutional mode's two entries), D2 v114 `Nav` (partner), D3 v92
 * `Main` and the generator's `BYROLE` (back office, by role). `section` names the count of
 * `core`'s menu counts (issue #132) the entry carries.
 */
export type StaffRole = Me['staffRoles'][number]
export type Entry = {
  href: string
  label: MessageKey
  icon: IconName
  section?: string
  /** Other sections whose pages belong to this entry, marked current on them. */
  also?: string[]
  /** Shown only in the institutional mode (a grant on a client group). */
  institutional?: boolean
  /**
   * In the institutional mode, where the entry leads and the count it carries in place of its
   * own: an LP team's one « Portefeuille » is INV-24's overview (D1 v286, owner's decision of 7
   * December 2026, scenario 2), its retail pages kept current under it.
   */
  lp?: { href: string; section: string; also?: string[] }
  /** Back office: the roles whose menu holds it (D3 `BYROLE`); all roles without it. */
  roles?: StaffRole[]
  sub?: Entry[]
}
export type Group = { title?: MessageKey; items: Entry[] }

const MO: StaffRole = 'middle_office'
const CO: StaffRole = 'compliance'
const SA: StaffRole = 'sales'
const AD: StaffRole = 'admin'

/** An LP team's « Portefeuille »: INV-24's overview (D1 v286). */
export const LP_PORTFOLIO = '/engagements'

export const MENUS: Record<Audience, Group[]> = {
  investor: [
    {
      title: 'app.investor.name',
      items: [
        // INV-70 « Vue du groupe » is reached from the institutional home (D1 v236 `Groupe`).
        { href: '/', label: 'portal.nav.investor.home', icon: 'home', also: ['/groupe'] },
        {
          href: '/portefeuille',
          label: 'portal.nav.investor.portfolio',
          icon: 'portfolio',
          section: 'portfolio',
          lp: { href: LP_PORTFOLIO, section: 'commitments', also: ['/portefeuille'] },
        },
        { href: '/souscrire', label: 'portal.nav.investor.subscribe', icon: 'add' },
        {
          href: '/documents',
          label: 'portal.nav.investor.documents',
          icon: 'folder',
          section: 'documents',
        },
        { href: '/assistante', label: 'portal.nav.investor.assistant', icon: 'assistant' },
        // INV-71 « Entités » (D1 v249 `Entites`): each entity's file, in the institutional mode.
        {
          href: '/entites',
          label: 'portal.nav.investor.entities',
          icon: 'entity',
          institutional: true,
        },
        {
          href: '/equipe',
          label: 'portal.nav.investor.team',
          icon: 'group',
          institutional: true,
        },
        { href: '/profil', label: 'portal.nav.investor.profile', icon: 'person' },
      ],
    },
  ],
  partner: [
    {
      title: 'app.partner.name',
      items: [
        { href: '/', label: 'portal.nav.partner.dashboard', icon: 'dashboard' },
        {
          href: '/clients',
          label: 'portal.nav.partner.clients',
          icon: 'group',
          section: 'clients',
        },
        {
          href: '/souscriptions',
          label: 'portal.nav.partner.subscriptions',
          icon: 'signature',
          section: 'subscriptions',
        },
        { href: '/agenda', label: 'portal.nav.partner.agenda', icon: 'calendar' },
        { href: '/fonds', label: 'portal.nav.partner.funds', icon: 'portfolio' },
        {
          href: '/documents',
          label: 'portal.nav.partner.documents',
          icon: 'folder',
          section: 'documents',
        },
        {
          href: '/cabinet',
          label: 'portal.nav.partner.firm',
          icon: 'entity',
          // One entry (owner, 29/11, D2 v114): « Rémunération » is a tab of « Cabinet », firm head only.
          section: 'firm',
        },
        { href: '/assistante', label: 'portal.nav.partner.assistant', icon: 'assistant' },
      ],
    },
    {
      title: 'portal.nav.partner.account',
      items: [
        { href: '/profil', label: 'portal.nav.partner.settings', icon: 'settings' },
        { href: '/aide', label: 'portal.nav.partner.help', icon: 'help' },
      ],
    },
  ],
  backoffice: [
    {
      title: 'app.backoffice.name',
      items: [
        {
          href: '/',
          label: 'portal.nav.backoffice.queue',
          icon: 'check-circle',
          section: 'queue',
          // BO-25-relation (D3 v98) and BO-26-contact (D3 v108): a request « Être mis en relation »
          // and a contact request are opened from the queue.
          also: ['/mises-en-relation', '/demandes-de-contact'],
        },
        {
          href: '/souscriptions',
          label: 'portal.nav.backoffice.subscriptions',
          icon: 'document',
          section: 'subscriptions',
        },
        {
          href: '/investisseurs',
          label: 'portal.nav.backoffice.investors',
          icon: 'group',
          section: 'investors',
        },
        {
          href: '/conformite',
          label: 'portal.nav.backoffice.compliance',
          icon: 'shield-check',
          section: 'compliance',
          roles: [CO, AD],
        },
        {
          href: '/partenaires',
          label: 'portal.nav.backoffice.partners',
          icon: 'entity',
          section: 'partners',
          roles: [MO, SA, AD],
        },
        { href: '/fonds', label: 'portal.nav.backoffice.funds', icon: 'trending-up' },
        {
          href: '/documents',
          label: 'portal.nav.backoffice.documents',
          icon: 'folder',
          roles: [MO, AD],
        },
        {
          href: '/operations',
          label: 'portal.nav.backoffice.operations',
          icon: 'bank',
          section: 'operations',
          roles: [MO, AD],
        },
        {
          href: '/administration',
          label: 'portal.nav.backoffice.admin',
          icon: 'settings',
          section: 'admin',
          roles: [MO, CO, AD],
        },
        { href: '/copilote', label: 'portal.nav.backoffice.copilot', icon: 'assistant' },
      ],
    },
  ],
}

/**
 * The account's entries in the drawer (issue #132) and on INV-100 at 390 px (D1 `MProfil`): links
 * whose address the shell acts on, « Changer de profil » and « Se déconnecter ».
 */
export const SWITCH_HREF = '#changer-de-profil'
export const SIGNOUT_HREF = '#se-deconnecter'

/** The investor's phone tab bar (D1 `MNav`): five tabs. */
export const INVESTOR_TABS = ['/', '/portefeuille', '/souscrire', '/documents', '/assistante']

/** The pages of every portal outside the menu, with their title. */
export const OTHER_PAGES: Record<string, MessageKey> = {
  '/notifications': 'portal.page.notifications',
  '/profil': 'portal.page.profile',
  '/profil/securite': 'portal.page.security',
  '/mentions-legales': 'ui.footer.link.legal',
  '/donnees-personnelles': 'ui.footer.link.privacy',
  '/accessibilite': 'ui.footer.link.accessibility',
  '/a-propos': 'ui.footer.link.about',
}

export const FOOTER_HREFS = {
  legal: '/mentions-legales',
  privacy: '/donnees-personnelles',
  accessibility: '/accessibilite',
  about: '/a-propos',
}

/** The menu a session sees: the institutional entries in that mode, the staff's by role. */
export function menuOf(audience: Audience, me: Me): Group[] {
  const institutional = me.grants.some((g) => g.scope === 'client_group')
  const keep = (entry: Entry) =>
    (!entry.institutional || institutional) &&
    (!entry.roles || entry.roles.some((r) => me.staffRoles.includes(r)))
  // The LP's way is read here and left out of every menu served: a retail one is as written.
  const moded = (entry: Entry): Entry => {
    if (!entry.lp) return entry
    const { lp, ...rest } = entry
    if (!institutional) return rest
    return {
      ...rest,
      href: lp.href,
      section: lp.section,
      also: [...(rest.also ?? []), ...(lp.also ?? [])],
    }
  }
  return MENUS[audience].map((group) => ({
    ...group,
    items: group.items.filter(keep).map(moded),
  }))
}

/**
 * The head of a page one level down (D1 v169, `Suivi`, `Position`, `Lecteur`): its title and the
 * back link over it, by a path pattern where `*` stands for one segment. `$1`, `$2` in the back
 * link's address are the segments the stars matched. A page whose title is data (a fund, a
 * document) names it with `PageHead`; the pattern's title is what the server draws first.
 */
/** A page's head; `phone`, the phone's shorter title where its frame draws one (D1 v228 `MMiseAJour`). */
export type Head = {
  title: MessageKey
  phone?: MessageKey
  /**
   * `reduce`: on the investor's phone bar, the icon « Réduire la vidéo » to the same address in
   * place of the back link (D1 v239 `MAssistantVideo`), named by this key.
   */
  back?: { href: string; label: MessageKey; reduce?: MessageKey }
}
export const HEADS: Partial<Record<Audience, Record<string, Head>>> = {
  investor: {
    '/notifications': {
      title: 'portal.page.notifications',
      back: { href: '/', label: 'portal.nav.investor.home' },
    },
    '/souscriptions': {
      title: 'inv.head.subscriptions',
      back: { href: '/', label: 'portal.nav.investor.home' },
    },
    '/souscriptions/*': {
      title: 'inv.head.tracking',
      back: { href: '/', label: 'portal.nav.investor.home' },
    },
    '/souscriptions/*/demandes/*': {
      title: 'inv.head.request',
      back: { href: '/souscriptions/$1', label: 'inv.head.tracking' },
    },
    '/souscriptions/*/reglement': {
      title: 'inv.head.payment',
      back: { href: '/souscriptions/$1', label: 'inv.head.tracking' },
    },
    // INV-71 « Mettre à jour » an entity's file, from « Entités » (D1 v249 `EntitesMiseAJour`).
    '/entites/*/mise-a-jour': {
      title: 'inv.entities.head.update',
      back: { href: '/entites', label: 'portal.nav.investor.entities' },
    },
    // INV-70 « Vue du groupe » (D1 v236 `Groupe`), reached from the institutional home (#573).
    '/groupe': {
      title: 'inv.group.title',
      back: { href: '/', label: 'portal.nav.investor.home' },
    },
    // A tab of Portefeuille (D1 v218 `Operations`): the section's title, no way back, before
    // the pattern of a position, which would take it.
    '/portefeuille/operations': { title: 'portal.nav.investor.portfolio' },
    '/portefeuille/calendrier': { title: 'portal.nav.investor.portfolio' },
    '/portefeuille/*': {
      title: 'inv.head.position',
      back: { href: '/portefeuille', label: 'portal.nav.investor.portfolio' },
    },
    // INV-101, reached from INV-100 « Profil » (D1 v219 `Dossier`).
    '/profil/dossier': {
      title: 'inv.head.dossier',
      back: { href: '/profil', label: 'portal.page.profile' },
    },
    // INV-102 and INV-104, from INV-100 « Profil » (D1 v219 `MonConseiller`, `InformationsLegales`).
    '/profil/conseiller': {
      title: 'inv.head.adviser',
      back: { href: '/profil', label: 'portal.page.profile' },
    },
    // « Écrire à mon conseiller » (D1 suite v66 `EcrireConseiller`, #1258), from INV-102.
    '/profil/conseiller/ecrire': {
      title: 'inv.adv.msg.title',
      back: { href: '/profil/conseiller', label: 'inv.head.adviser' },
    },
    '/profil/informations-legales': {
      title: 'inv.head.legal',
      back: { href: '/profil', label: 'portal.page.profile' },
    },
    // INV-105 « Aide et contact », from INV-100 « Profil » (D1 v239 `AideContact`, #573).
    '/profil/aide': {
      title: 'inv.help.title',
      back: { href: '/profil', label: 'portal.page.profile' },
    },
    '/profil/securite': {
      title: 'portal.page.security',
      back: { href: '/profil', label: 'portal.page.profile' },
    },
    // INV-106, from the file's « Modifier » (lot 9, #149: « Bientôt » until then).
    '/profil/dossier/mise-a-jour': {
      title: 'inv.head.update',
      phone: 'inv.head.update.phone',
      back: { href: '/profil/dossier', label: 'inv.head.dossier' },
    },
    // « Répondre à une demande » on her file (D1 suite v11 `DossierDemande`, #934).
    '/profil/dossier/demandes/*': {
      title: 'inv.head.request',
      back: { href: '/profil/dossier', label: 'inv.head.dossier' },
    },
    '/documents/*': {
      title: 'inv.head.document',
      back: { href: '/documents', label: 'portal.nav.investor.documents' },
    },
    // INV-91 « Session vidéo » (D1 v239 `AssistantVideo`, #389), from the assistant.
    '/assistante/video': {
      title: 'assistant.video.head',
      back: {
        href: '/assistante',
        label: 'portal.nav.investor.assistant',
        reduce: 'assistant.video.reduce',
      },
    },
  },
}

/** The head a path takes from its audience's patterns, the back link's address filled in. */
export function headOf(
  heads: Record<
    string,
    { title: string; phone?: string; back?: { href: string; label: string; reduce?: string } }
  >,
  path: string,
) {
  const parts = path.split('/')
  for (const [pattern, head] of Object.entries(heads)) {
    const want = pattern.split('/')
    if (want.length !== parts.length) continue
    if (!want.every((w, i) => w === '*' || w === parts[i])) continue
    const stars = want.flatMap((w, i) => (w === '*' ? [parts[i] ?? ''] : []))
    const href = head.back?.href.replace(/\$(\d)/g, (_, n) => stars[Number(n) - 1] ?? '')
    return {
      title: head.title,
      ...(head.phone ? { phone: head.phone } : {}),
      back: head.back && href ? { ...head.back, href } : undefined,
    }
  }
  return null
}

/** Every page's title, by path: what the shell's top bar shows. */
export function titlesOf(audience: Audience): Record<string, MessageKey> {
  const titles: Record<string, MessageKey> = {}
  for (const group of MENUS[audience])
    for (const entry of group.items) {
      titles[entry.href] = entry.label
      if (entry.lp) titles[entry.lp.href] = entry.label
      for (const sub of entry.sub ?? []) titles[sub.href] = sub.label
    }
  // The menu names a page first (the partner's « Profil et préférences » is `/profil`).
  for (const [href, label] of Object.entries(OTHER_PAGES)) titles[href] ??= label
  return titles
}
