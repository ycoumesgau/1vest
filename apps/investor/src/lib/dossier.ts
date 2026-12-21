import type { MessageKey } from '@1vest/i18n'
import type { Provenance } from '@1vest/ui'
import type { InvestorFile, SustainabilityPreferences } from './core'
import { longDay } from './dealing'
import { isDemoIban } from './demo-iban'
import { channelOf, enteredMark } from './entered'
import { askBanner, askCardText, fileAsks, PIECE_KINDS } from './file-asks'
import { type RecapDocument, recapCards } from './recap'
import type { Texts } from './text'

type Tone = 'success' | 'warning' | 'info' | 'error'
type Data = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Data) : {})

/** A card of INV-101 (D1 v219 `Dossier`): one block of her file, as she reads it outside an order. */
export type DossierCard = {
  id: string
  title: string
  /** The blocks « Tout est exact » confirms again. */
  blockIds: string[]
  status: { tone: Tone; label: string }
  confirmedOn?: string
  /** The card's own sentence once confirmed (« Auto-certification signée par vous le … »). */
  doneText?: string
  items: { label: string; value: string; from?: Provenance }[]
  /** The bank card: the one card lot 3 opens in place (D1 `DossierCompte`). */
  bank?: boolean
  /** A new account in checking (D1 `DossierCompteEnvoye`): the file stays up to date. */
  checking?: boolean
  /**
   * An account the back office entered, awaiting her code (#345, D1 v233 `DossierCompteSaisi`):
   * the block she confirms with it.
   */
  entered?: { blockId: string }
  /**
   * The foot's button where it is not « Modifier » tertiary (D1 v219 `Dossier`): « Remplacer la
   * pièce » secondary while the piece expires, « Ma situation a changé » on the suitability.
   */
  edit?: { label: string; variant: 'secondary' | 'tertiary' }
  /**
   * #1110 (D1 (suite) v37, B1): the ELTIF assessment's card, whose « Modifier mes préférences »
   * opens the dialog on these preferences, « Ma situation a changé » beside it.
   */
  preferences?: { current: SustainabilityPreferences | null; situation: string }
  /**
   * What 1vest asks on this block (D1 suite v11 `DossierDemande`, #934): the foot's sentence
   * and the one button, which opens the answer page, whatever the file's state.
   */
  ask?: {
    text: string
    icon: 'mail' | 'info'
    href: string
    label: string
    /** Tertiary once she said she sent it by e-mail (« Voir la demande », D1 suite v18). */
    variant: 'primary' | 'secondary' | 'tertiary'
  }
}

export type DossierFact = { label: string; value: string; small?: string }

/**
 * While 1vest holds the file (D1 suite v11 `DossierEnRevue`, #938): sent or in review
 * (`review`), an item asked during the review (`requested`, `DossierDemande`, #934), or not
 * approved (`rejected`). `core` refuses the holder any change then, so INV-101 offers none: no
 * « Modifier », no « Remplacer la pièce », no « Tout est exact »; only what is asked keeps its
 * button.
 */
export const heldByOnevest = (file: {
  status: string
  update?: { sentAt: string | null } | null
}): 'review' | 'requested' | 'rejected' | null =>
  file.status === 'submitted' || file.status === 'in_review'
    ? 'review'
    : // An item asked while her update is open, not sent: INV-106 is hers to finish (v11).
      file.status === 'info_requested' && !(file.update && file.update.sentAt === null)
      ? 'requested'
      : file.status === 'rejected'
        ? 'rejected'
        : null

/** The line of a card that shows a piece: the one its refusal marks (v11 `DossierDemande`). */
const LINE_OF: Record<string, MessageKey> = {
  identity_document: 'inv.recap.piece',
  proof_of_address: 'inv.recap.proof',
  bank_statement_header: 'inv.recap.iban',
}

export type Dossier = {
  facts: DossierFact[]
  /** The piece that expires within three months: the banner over the cards. */
  expiring: { title: string; body: string } | null
  /**
   * 1vest holds the file (D1 suite v11 `DossierEnRevue`): the one banner that says why nothing
   * is offered, and « Écrire à 1vest » (`write`) where the frame draws it.
   */
  held: {
    kind: 'review' | 'answered' | 'rejected'
    title: string
    body: string
    write: boolean
  } | null
  /** What 1vest asks of her on the file: a banner each, at the top (D1 suite v11 `DossierDemande`). */
  asks: (ReturnType<typeof askBanner> & { id: string })[]
  /** An account the back office entered, awaiting her code: its banner (D1 v233). */
  entered: { title: string; body: string } | null
  cards: DossierCard[]
  /** What « Rien n'a changé ? » says, by how many cards it confirms. */
  bar: string
  /** The current account's IBAN, which a new one replaces (« Il remplace … »). */
  iban: string | null
  /** The warning of a debit planned on the current account (D1 `DossierCompte`). */
  debit: { title: string; body: string } | null
  /**
   * The file in one line, as INV-100 lists it (D1 v219 `Profil`, « Votre espace »): its status,
   * then the identity piece's end when it is within three months (the banner of INV-101).
   */
  summary: string
}

/**
 * #345: where INV-106 and INV-50 send her to confirm an account entered for her: INV-101, its
 * code asked on arrival (D1 v234 `MiseAJourCompteSaisi`, v233 `InfosAJourCompteSaisi`).
 */
export const ENTERED_CODE = '/profil/dossier?compte=code'

/** An IBAN by groups of four, bound by no-break spaces as the frames write it. */
export const groupedIban = (iban: string) => iban.replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ')

const PIECES = ['identity_card', 'passport', 'residence_permit'] as const
const pieceOf = (type: string) => ((PIECES as readonly string[]).includes(type) ? type : 'identity')

/** How far ahead a piece is said to expire: `core`'s `DUE_SOON_DAYS`, which ages the block. */
const SOON_DAYS = 90

/**
 * « Expire dans moins de trois mois » (D1 v219 `Dossier`, INV-50 point 16): the piece ends within
 * 90 days of today in Paris, the day `core` marks its block « due soon ».
 */
export function expiresSoon(expiresOn: string, today: string) {
  const limit = new Date(Date.parse(`${today}T00:00:00Z`) + SOON_DAYS * 86_400_000)
  return expiresOn >= today && expiresOn <= limit.toISOString().slice(0, 10)
}

/**
 * What « Rien n'a changé ? » says, by how many cards it confirms (« vos six blocs »); with an
 * account awaiting her code, « vos cinq autres blocs », the account apart (D1 v233).
 */
function barOf(count: number, entered: boolean, x: Texts) {
  // The count in words up to nine, as the frame writes it.
  const words =
    count >= 2 && count <= 9 ? x.say(`inv.dossier.count.${count}` as MessageKey) : String(count)
  if (entered)
    return x.say(count === 1 ? 'inv.entered.bar.one' : 'inv.entered.bar.many', { count: words })
  return x.say(count === 1 ? 'inv.dossier.bar.text.one' : 'inv.dossier.bar.text.many', {
    count: words,
  })
}

/** The confirmation lines of the file outside a subscription (INV-101). */
export function dossierOf(
  file: InvestorFile,
  documents: readonly RecapDocument[],
  x: Texts,
  today: string,
  /** Her adviser (`referent`), else null for a direct client: who explains a refusal. */
  adviser: { name: string | null } | null = null,
  /** The user signed in: what is asked of another member of the holder is not hers. */
  me: string | null = null,
): Dossier {
  const current = file.blocks
  // What 1vest asks of her on the file (v11 `DossierDemande`), the oldest first.
  const asks = fileAsks(file, x, me)
  // Asked during the review, but nothing of her (a request to her adviser): in review, as it is.
  const holding = heldByOnevest(file)
  const held = holding === 'requested' && asks.length === 0 ? 'review' : holding
  const of = (kind: string) => current.find((b) => b.kind === kind)
  const identity = of('identity')
  const piece = obj(identity?.data.idDocument)
  const pieceType = pieceOf(str(piece.type))
  const expiresOn = str(piece.expiresOn)
  const soon = expiresOn !== '' && expiresSoon(expiresOn, today)
  const approved = file.status === 'approved'
  const bank = of('bank_details')
  // An account 1vest entered is « (fictif) » as D1 v233 draws it; hers, when visibly so.
  const demo = Boolean(bank?.source.startsWith('backoffice_')) || isDemoIban(str(bank?.data.iban))
  // The account is checked again after a change by its holder on an approved file (D1
  // `DossierCompteEnvoye`): the only way she changes it there is with a code.
  // An account the back office entered awaits her code first (#345, D1 v233 `DossierCompteSaisi`).
  const entered = bank?.awaitsCode === true ? bank : null
  const checking = !entered && bank?.status === 'pending_validation'
  // « Saisi par 1vest le …, d'après le RIB reçu par courrier » (or by e-mail: D3 v133 takes no
  // account by phone), « · il remplace le compte se terminant par 0233 » once `core` names it.
  const byStaff = bank?.source.startsWith('backoffice_') ? bank : null
  const staffMark = byStaff ? enteredMark(byStaff, x) : null

  const keep: Record<string, MessageKey[]> = {
    'c-identity': ['inv.recap.name', 'inv.recap.born', 'inv.recap.nationality', 'inv.recap.piece'],
    // A direct client's proof of address, which she gave herself (D1 v225 `DossierDirect`); the
    // advised client's card leaves it out (v223 `Dossier`).
    'c-contact':
      file.suitability?.type === 'adviser_attestation'
        ? ['inv.recap.home', 'inv.recap.phone', 'inv.recap.email']
        : ['inv.recap.home', 'inv.recap.proof', 'inv.recap.phone', 'inv.recap.email'],
    'c-situation': ['inv.recap.situation.status', 'inv.recap.situation.origin'],
    'c-tax': [
      'inv.recap.tax.countries',
      'inv.recap.tax.tin',
      'inv.recap.tax.us',
      'inv.recap.tax.pep',
    ],
    'c-bank': ['inv.recap.iban', 'inv.recap.bic', 'inv.recap.holder'],
  }
  const situation = of('wealth_and_source_of_funds')
  const bands = ['incomeBand', 'netWealthBand', 'financialAssetsBand'].some(
    (k) => str(situation?.data[k]) !== '',
  )

  // The review's date: a new account sent for checking does not move it (D1 v223
  // `DossierCompteEnvoye`).
  const last = current
    .filter((b) => b.status !== 'pending_validation')
    .map((b) => b.confirmedByHolderAt)
    .filter((at): at is string => Boolean(at))
    .sort()
    .at(-1)
  // « Envoyé pour revue le … » under every card while 1vest holds it: the day it was sent, else
  // her last confirmation, which she gave when sending it.
  const sentOn = held ? (file.submittedAt ?? last) : undefined

  const cards: DossierCard[] = recapCards(current, [], documents, x).map((card) => {
    const wanted = keep[card.id] ?? []
    let items = card.items
      .filter((i) => i.key !== undefined && wanted.includes(i.key))
      .map(({ key, ...item }) => {
        // The piece that expires says so on its line (D1 v219 `Dossier`).
        // The piece that expires says so on its line (D1 v219 `Dossier`); otherwise its line
        // carries no origin (v225 `DossierDirect`).
        if (key === 'inv.recap.piece')
          return soon
            ? { ...item, from: { icon: 'calendar', text: x.say('inv.dossier.expiring.mark') } }
            : { label: item.label, value: item.value }
        // Only the IBAN keeps its origin on the bank card; the BIC is fictitious too, unless the
        // account is one a created account typed (never called « fictif »).
        if (key === 'inv.recap.bic')
          return {
            label: x.say(demo ? 'inv.dossier.bic' : 'inv.dossier.bic.plain'),
            value: item.value,
          }
        if (key === 'inv.recap.iban' && !demo)
          item = { ...item, label: x.say('inv.dossier.iban.plain') }
        if (key === 'inv.recap.holder') return { label: item.label, value: item.value }
        if (key === 'inv.recap.proof')
          return { ...item, from: { icon: 'document', text: x.say('inv.from.document') } }
        if (key === 'inv.recap.iban' && (entered || checking) && staffMark)
          return { ...item, from: { icon: 'mail', text: staffMark } }
        if (key === 'inv.recap.iban' && checking && bank?.source === 'holder')
          return {
            ...item,
            from: {
              icon: 'edit',
              // « · remplace … » once `core` names the account it replaces (D1 v223).
              text: bank.replacesIban
                ? x.say('inv.dossier.from.you.on.replaces', {
                    date: x.day(bank.createdAt),
                    iban: groupedIban(bank.replacesIban),
                  })
                : x.say('inv.dossier.from.you.on', { date: x.day(bank.createdAt) }),
            },
          }
        return item
      }) as DossierCard['items']
    // The bands are summed up in one line, never shown here (D1 v219 `Dossier`).
    if (card.id === 'c-situation' && bands && situation) {
      const first = items[0] ? [items[0]] : []
      const from = items.find((i) => i.from)?.from ?? card.items.find((i) => i.from)?.from
      items = [
        ...first,
        {
          label: x.say('inv.dossier.situation.bands'),
          value: x.say('inv.dossier.situation.bands.value', { date: x.day(situation.createdAt) }),
          ...(from ? { from } : {}),
        },
        ...items.slice(1),
      ]
    }
    const done = card.state === 'done'
    const status: DossierCard['status'] =
      card.id === 'c-bank' && entered
        ? { tone: 'warning', label: x.say('inv.entered.badge') }
        : card.id === 'c-bank' && checking
          ? { tone: 'info', label: x.say('inv.dossier.bank.checking') }
          : done
            ? { tone: 'success', label: x.say('inv.recap.state.done') }
            : card.state === 'confirm'
              ? { tone: 'warning', label: x.say('inv.recap.state.confirm') }
              : { tone: 'info', label: x.say('inv.recap.state.complete') }
    const doneText =
      done && card.confirmedOn
        ? card.id === 'c-tax'
          ? x.say('inv.dossier.tax.done', { date: card.confirmedOn })
          : card.id === 'c-bank' && checking && approved
            ? x.say('inv.dossier.bank.done.code', { date: card.confirmedOn })
            : undefined
        : undefined
    return {
      id: card.id,
      title: card.title,
      blockIds: card.blockIds,
      status,
      confirmedOn: card.confirmedOn,
      ...(doneText ? { doneText } : {}),
      items,
      ...(card.id === 'c-bank' ? { bank: true } : {}),
      ...(card.id === 'c-bank' && checking ? { checking: true } : {}),
      ...(card.id === 'c-bank' && entered ? { entered: { blockId: entered.id } } : {}),
      // « Remplacer la pièce », secondary, whatever its date (D1 v219 `Dossier`, v225 `DossierDirect`).
      ...(card.id === 'c-identity'
        ? { edit: { label: x.say('inv.dossier.replace'), variant: 'secondary' as const } }
        : {}),
    }
  })

  // « Adéquation de vos investissements » for an advised client (D1 v219 `Dossier`); her own
  // « Test du caractère approprié » for a direct client (v225 `DossierDirect`, open point 23).
  const s = file.suitability
  if (s?.type === 'adviser_attestation' && s.by) {
    // `core` may not name the adviser (an account without a display name): the firm, or neither.
    const { name, firm } = s.by
    const by =
      name && firm
        ? x.say('inv.dossier.suitability.by.adviser', { name, firm })
        : name || firm
          ? x.say('inv.dossier.suitability.by.adviser.nofirm', { name: (name ?? firm) as string })
          : x.say('inv.dossier.suitability.by.adviser.none')
    cards.push({
      id: 'c-suitability',
      title: x.say('inv.dossier.suitability'),
      blockIds: [],
      status: { tone: 'success', label: x.say('inv.recap.state.done') },
      confirmedOn: x.day(s.doneAt),
      doneText: x.say('inv.dossier.suitability.done', { date: x.day(s.doneAt) }),
      edit: { label: x.say('inv.dossier.situation.changed'), variant: 'tertiary' },
      items: [
        { label: x.say('inv.dossier.suitability.by'), value: by },
        {
          label: x.say('inv.dossier.suitability.last'),
          value: s.subscription
            ? x.say('inv.dossier.suitability.last.for', {
                date: x.day(s.doneAt),
                fund: s.subscription.fundName,
              })
            : x.day(s.doneAt),
        },
      ],
    })
  } else if (s?.type === 'appropriateness') {
    const profiles = s.profiles ?? []
    // Past its date the test is to take again (badge « À refaire », not drawn).
    const valid = !s.validUntil || s.validUntil >= today
    cards.push({
      id: 'c-test',
      title: x.say('inv.dossier.test'),
      blockIds: [],
      status: valid
        ? { tone: 'success', label: x.say('inv.recap.state.done') }
        : { tone: 'warning', label: x.say('inv.dossier.test.redo') },
      confirmedOn: x.day(s.doneAt),
      doneText: x.say('inv.dossier.test.done', { date: x.day(s.doneAt) }),
      edit: { label: x.say('inv.dossier.situation.changed'), variant: 'tertiary' },
      items: [
        { label: x.say('inv.dossier.test.by'), value: x.say('inv.dossier.test.by.you') },
        // One kind tested: its result, then the validity (v225 `DossierDirect`). Each kind
        // tested: one line of its own, its validity under it (v226 `DossierDirectDeuxTests`).
        ...(profiles.length > 1
          ? profiles.map((p) => ({
              label: x.say(`inv.dossier.test.type.${p.liquidityProfile}` as MessageKey),
              value: x.say(`inv.dossier.test.type.${p.result}` as MessageKey),
              from: {
                icon: 'calendar',
                text: x.say('inv.dossier.test.type.valid', {
                  from: x.day(p.doneAt),
                  to: x.day(p.validUntil),
                }),
              },
            }))
          : [
              ...profiles.map((p) => ({
                label: x.say('inv.dossier.test.result'),
                value: x.say(`inv.dossier.test.result.${p.result}` as MessageKey, {
                  kind: x.say(`inv.dossier.test.kind.${p.liquidityProfile}` as MessageKey),
                }),
              })),
              ...(s.validUntil
                ? [
                    {
                      label: x.say('inv.dossier.test.valid'),
                      value: x.say('inv.dossier.test.valid.value', {
                        from: x.day(s.doneAt),
                        to: x.day(s.validUntil),
                      }),
                    },
                  ]
                : []),
            ]),
        ...((s.untested ?? []).length > 0
          ? [
              {
                label: x.say('inv.dossier.test.others'),
                value: x.say('inv.dossier.test.others.value'),
              },
            ]
          : []),
      ],
    })
  }

  // #1110 (D1 (suite) v37 `DurabiliteSuite`, B1, B5): « Évaluation de l'adéquation, ELTIF », her
  // preferences on a line of their own, « Modifier mes préférences » then « Ma situation a
  // changé ». Without a valid ELTIF assessment, no card: the next test asks them.
  const eltif = file.eltif
  if (eltif) {
    const fund = eltif.fundName
    cards.push({
      id: 'c-eltif',
      title: x.say('inv.dossier.eltif'),
      blockIds: [],
      status: { tone: 'success', label: x.say('inv.recap.state.done') },
      confirmedOn: x.day(eltif.doneAt),
      doneText: x.say('inv.dossier.eltif.answered', { date: x.day(eltif.answeredAt) }),
      edit: { label: x.say('inv.dossier.eltif.edit'), variant: 'tertiary' },
      preferences: {
        current: eltif.preferences,
        situation: x.say('inv.dossier.situation.changed'),
      },
      items: [
        { label: x.say('inv.dossier.test.by'), value: x.say('inv.dossier.test.by.you') },
        {
          label: x.say('inv.dossier.test.result'),
          value: fund
            ? x.say(`inv.dossier.eltif.result.${eltif.result}.for` as MessageKey, { fund })
            : x.say(`inv.dossier.eltif.result.${eltif.result}` as MessageKey),
        },
        ...(eltif.validUntil
          ? [
              {
                label: x.say('inv.dossier.test.valid'),
                value: x.say('inv.dossier.test.valid.value', {
                  from: x.day(eltif.doneAt),
                  to: x.day(eltif.validUntil),
                }),
              },
            ]
          : []),
        {
          label: x.say('inv.dossier.eltif.preferences'),
          value: preferencesSaid(eltif.preferences, x),
          from: {
            icon: 'edit',
            text: eltif.changedAt
              ? x.say('inv.dossier.eltif.changed', {
                  date: x.day(eltif.changedAt),
                  time: clock(eltif.changedAt),
                })
              : x.say('inv.dossier.eltif.answered', { date: x.day(eltif.answeredAt) }),
          },
        },
      ],
    })
  }

  // 1vest holds it: « En revue » on every card (none once refused), « Envoyé pour revue le … »
  // in its foot, and no button (D1 suite v11 `DossierEnRevue`).
  if (held) {
    for (const [i, card] of cards.entries()) {
      cards[i] = {
        ...card,
        status: {
          tone: 'info',
          label: held === 'rejected' ? '' : x.say('inv.dossier.held.badge'),
        },
        ...(sentOn
          ? {
              confirmedOn: x.day(sentOn),
              doneText: x.say('inv.dossier.held.done', { date: x.day(sentOn) }),
            }
          : {}),
      }
    }
  }

  // What 1vest asks on a block: its badge, its sentence and its one button (v11
  // `DossierDemande`); the oldest ask of a block first, the others keep their banner's button.
  // A piece to provide leaves its block as is.
  const placed = new Map<string, string>()
  // Each ask starts from the card as it was: the oldest's badge never sits over a newer's marks.
  const before = [...cards]
  for (const ask of [...asks].reverse()) {
    const i = before.findIndex((c) => c.id === ask.card)
    const card = before[i]
    if (!card || ask.kind === 'provide') continue
    placed.set(card.id, ask.id)
    // Said sent by e-mail (D1 suite v18 `DossierEnvoyeEmail`): « Envoyé par e-mail », its date at
    // the foot, and « Voir la demande » in the back; no « Répondre » first.
    if (ask.emailedOn) {
      const text = x.say(
        (ask.piece && PIECE_KINDS.includes(ask.piece)
          ? `inv.asks.emailed.card.${ask.piece}`
          : 'inv.asks.emailed.card') as MessageKey,
        { date: x.day(ask.emailedOn) },
      )
      cards[i] = {
        ...card,
        status: { tone: 'info', label: x.say('inv.asks.emailed.badge') },
        confirmedOn: card.confirmedOn ?? x.day(ask.emailedOn),
        doneText: text,
        ask: {
          text,
          icon: 'mail',
          href: ask.href,
          label: x.say('inv.asks.emailed.see'),
          variant: 'tertiary',
        },
      }
      continue
    }
    const replace = ask.kind === 'replace'
    const mark = replace
      ? {
          icon: 'error' as const,
          tone: 'error' as const,
          text: ask.reason
            ? x.say('inv.asks.mark.refused.reason', { date: x.day(ask.on), reason: ask.reason })
            : x.say('inv.asks.mark.refused', { date: x.day(ask.on) }),
        }
      : null
    // The line of the refused piece, when its card shows one.
    const line = ask.piece ? LINE_OF[ask.piece] : undefined
    const text = askCardText(ask, x)
    cards[i] = {
      ...card,
      status: {
        tone: replace ? 'error' : 'warning',
        label: x.say(replace ? 'inv.asks.badge.replace' : 'inv.asks.badge.answer'),
      },
      // The refused piece's line says why (« Refusée le … : la photo est illisible »).
      items:
        mark && line
          ? card.items.map((item) => (item.label === x.say(line) ? { ...item, from: mark } : item))
          : card.items,
      confirmedOn: card.confirmedOn ?? x.day(ask.on),
      doneText: text,
      ask: {
        text,
        icon: replace ? 'info' : 'mail',
        href: ask.href,
        label: x.say(replace ? 'inv.asks.card.replace.go' : 'inv.asks.go.answer'),
        variant: replace ? 'primary' : 'secondary',
      },
    }
  }
  // An item asked during the review: since when, and by when (v11 `DossierDemande`).
  const asked = asks.find((a) => a.kind === 'answer') ?? asks[0]
  const due = asks.find((a) => a.kind === 'answer' && a.dueOn && !a.emailedOn)?.dueOn
  // Every ask said sent by e-mail (D1 suite v18): in review, her answer, and what 1vest does.
  const emailed =
    held === 'requested' && asks.length > 0 && asks.every((a) => a.emailedOn) ? asks[0] : null

  const next = held ? null : file.nextUpdate
  const nextWhy = !next
    ? undefined
    : next.reason === 'identity'
      ? x.say(`inv.dossier.facts.next.${pieceType}` as MessageKey)
      : next.reason === 'review'
        ? x.say('inv.dossier.facts.next.review')
        : next.reason === 'appropriateness'
          ? x.say('inv.dossier.facts.next.appropriateness')
          : x.say('inv.dossier.facts.next.block')
  // INV-100 names the status as before; INV-101 says « En revue par 1vest » (v11).
  const status = x.say(`inv.dossier.facts.file.${file.status}` as MessageKey) ?? file.status
  const g = str(identity?.data.civility) === 'Mme' ? 'f' : 'm'
  const facts: DossierFact[] = [
    {
      label: x.say('inv.dossier.facts.file'),
      value:
        held === 'review' || emailed
          ? x.say('inv.dossier.held.review')
          : held === 'requested'
            ? x.say('inv.asks.answer.title')
            : status,
      ...(approved && file.approvedAt
        ? { small: x.say('inv.dossier.facts.file.validated', { date: x.day(file.approvedAt) }) }
        : emailed
          ? { small: x.say('inv.asks.emailed.since', { date: x.day(emailed.on) }) }
          : held === 'requested' && asked
            ? { small: x.say('inv.asks.since', { date: x.day(asked.on) }) }
            : held === 'review' && file.submittedAt
              ? { small: x.say('inv.dossier.held.sent', { date: x.day(file.submittedAt) }) }
              : held === 'rejected' && file.rejectedAt
                ? { small: x.say('inv.dossier.held.decided', { date: x.day(file.rejectedAt) }) }
                : {}),
    },
    // Said sent by e-mail, the frame draws three facts, no « Dernière confirmation » (D1 suite v14).
    ...(last && !emailed
      ? [
          {
            label: x.say('inv.dossier.facts.last'),
            value: x.day(last),
            // Confirmed when she sent the file, a day before 1vest validated it (D1 v225
            // `DossierDirect`), or at a review validated the same day (v219 `Dossier`).
            small: x.say(
              held ||
                (file.approvedAt &&
                  x.day(last) !== x.day(file.approvedAt) &&
                  last < file.approvedAt)
                ? 'inv.dossier.facts.last.sent'
                : 'inv.dossier.facts.last.by',
            ),
          },
        ]
      : []),
    ...(next
      ? [
          {
            label: x.say('inv.dossier.facts.next'),
            value: x.say('inv.dossier.facts.next.before', { date: x.day(next.dueOn) }),
            ...(nextWhy ? { small: nextWhy } : {}),
          },
        ]
      : []),
    // What comes next while 1vest holds it: its answer, told here only (a refusal sends no
    // e-mail), or her adviser once refused, else « Écrire à 1vest » (D1 suite v12).
    ...(emailed?.emailedOn
      ? [
          {
            label: x.say('inv.ask.emailed.answer'),
            value: x.say('inv.ask.emailed.answer.value'),
            small: x.say('inv.ask.emailed.answer.small', { date: x.day(emailed.emailedOn) }),
          },
          {
            label: x.say('inv.dossier.held.then'),
            value: x.say('inv.asks.emailed.then.value'),
            small: x.say('inv.asks.emailed.then.small'),
          },
        ]
      : []),
    ...(emailed
      ? []
      : held === 'review'
        ? [
            {
              label: x.say('inv.dossier.held.then'),
              value: x.say('inv.dossier.held.then.answer'),
              small: x.say(`inv.dossier.held.then.answer.${g}`),
            },
          ]
        : held === 'requested' && due
          ? [
              {
                label: x.say('inv.asks.due'),
                value: x.say('inv.dossier.facts.next.before', { date: x.day(due) }),
                small: x.say('inv.asks.due.small'),
              },
            ]
          : held === 'rejected'
            ? [
                adviser
                  ? {
                      label: x.say('inv.dossier.held.then'),
                      value: x.say('inv.dossier.held.then.adviser'),
                      small: x.say('inv.dossier.held.then.adviser.small'),
                    }
                  : {
                      label: x.say('inv.dossier.held.then'),
                      value: x.say('inv.dossier.held.then.write'),
                      small: x.say('inv.dossier.held.then.write.small'),
                    },
              ]
            : []),
  ]

  const debit = file.plannedDebit
  // Her own test, for a direct client: when it expires (D1 v227 `ProfilDirect`).
  const test =
    file.suitability?.type === 'appropriateness' &&
    file.suitability.validUntil &&
    file.suitability.validUntil >= today
      ? file.suitability.validUntil
      : null
  // INV-100's line while in review: since when, the piece's end left to the home (D1 suite v12
  // `DossierRevueAppels`).
  const summary =
    held === 'review'
      ? file.submittedAt
        ? x.say('inv.dossier.summary.held', { date: x.day(file.submittedAt) })
        : x.say('inv.dossier.summary.held.undated')
      : soon
        ? x.say('inv.dossier.summary.expires', {
            status,
            piece: x.say(`inv.dossier.expiring.${pieceType}` as MessageKey, {
              date: x.day(expiresOn),
            }),
          })
        : test
          ? x.say('inv.dossier.summary.test', { status, date: x.day(test) })
          : x.say('inv.dossier.summary', { status })
  return {
    summary,
    facts,
    held: heldBanner(held, file, adviser, x, answeredOn(file), g),
    asks: asks.map((a) => ({
      id: a.id,
      ...askBanner(a, Boolean(held), x, a.card !== null && placed.get(a.card) === a.id),
    })),
    // The piece's end stays on its line; the banner's « Mettre à jour » waits for the review.
    expiring:
      soon && !held
        ? {
            title: x.say(`inv.dossier.expiring.${pieceType}` as MessageKey, {
              date: x.day(expiresOn),
            }),
            body: x.say('inv.dossier.expiring.body'),
          }
        : null,
    entered: entered
      ? {
          title: x.say('inv.entered.banner.title'),
          body: x.say(`inv.entered.banner.body.${channelOf(entered)}`, {
            date: x.day(entered.createdAt),
          }),
        }
      : null,
    cards,
    bar: barOf(entered ? cards.length - 1 : cards.length, Boolean(entered), x),
    iban: str(bank?.data.iban) || null,
    debit: debit
      ? {
          title: x.say('inv.dossier.debit.title'),
          body: x.say('inv.dossier.debit.body', {
            amount: x.money(debit.amount),
            date: longDay(debit.date, x, false),
            fund: debit.fundName,
          }),
        }
      : null,
  }
}

/**
 * When she answered what 1vest asked during this review, the last time, else null: the review
 * then resumed (`core`, the last answer), and INV-101 says « Votre réponse est envoyée » (v11).
 */
function answeredOn(
  file: Pick<InvestorFile, 'id' | 'requests' | 'submittedAt' | 'approvedAt'>,
): string | null {
  // This review's: after the file was last sent, and after it was last approved (a review
  // reopened with no new submission, BO-24 on an approved file).
  const since = [file.submittedAt ?? '', file.approvedAt ?? ''].sort().at(-1) ?? ''
  const answers = file.requests
    .filter(
      (r) =>
        r.investorFileId === file.id &&
        r.addresseeRole === 'investor' &&
        r.status === 'answered' &&
        r.answeredAt !== null &&
        r.answeredAt >= since,
    )
    .map((r) => r.answeredAt as string)
    .sort()
  return answers.at(-1) ?? null
}

/** The one banner of a file 1vest holds (D1 suite v11 `DossierEnRevue`). */
function heldBanner(
  held: 'review' | 'requested' | 'rejected' | null,
  file: Pick<InvestorFile, 'submittedAt' | 'rejectedAt'>,
  adviser: { name: string | null } | null,
  x: Texts,
  answered: string | null,
  g: 'f' | 'm',
): Dossier['held'] {
  if (held === 'review' && answered)
    return {
      kind: 'answered',
      title: x.say('inv.asks.answered.title'),
      body: x.say(g === 'f' ? 'inv.asks.answered.body.f' : 'inv.asks.answered.body', {
        date: x.day(answered),
      }),
      write: true,
    }
  if (held === 'review')
    return {
      kind: held,
      title: file.submittedAt
        ? x.say('inv.dossier.held.title', { date: x.day(file.submittedAt) })
        : x.say('inv.dossier.held.title.undated'),
      body: x.say('inv.dossier.held.body'),
      write: true,
    }
  if (held !== 'rejected') return null
  // The reason of the decision is never written here (v11).
  const then = !adviser
    ? x.say('inv.dossier.rejected.direct')
    : adviser.name
      ? x.say('inv.dossier.rejected.adviser', { name: adviser.name })
      : x.say('inv.dossier.rejected.adviser.unnamed')
  return {
    kind: held,
    title: x.say('inv.dossier.rejected.title'),
    body: file.rejectedAt
      ? `${x.say('inv.dossier.rejected.on', { date: x.day(file.rejectedAt) })} ${then}`
      : then,
    write: !adviser,
  }
}

/**
 * Whether « Tout est exact » stays on: every card up to date, or a new account checked (D1 v223
 * `DossierCompteEnvoye`), or an account entered for her awaiting her code, apart (v233).
 */
export const canConfirmAll = (
  cards: Pick<DossierCard, 'status' | 'checking' | 'entered' | 'ask'>[],
) =>
  // A card 1vest asks something on is not confirmed as it is (#934).
  cards.every((c) => !c.ask && (c.status.tone === 'success' || c.checking || Boolean(c.entered)))

/** Her preferences in one sentence each (D1 (suite) v37, B1), or « Aucune préférence ». */
export function preferencesSaid(p: SustainabilityPreferences | null, x: Texts): string {
  if (!p) return x.say('inv.dossier.eltif.preferences.none')
  const lines: string[] = []
  if (p.taxonomy !== undefined) {
    lines.push(x.say('inv.dossier.eltif.preferences.taxonomy', { n: p.taxonomy }))
  }
  if (p.sfdr !== undefined) lines.push(x.say('inv.dossier.eltif.preferences.sfdr', { n: p.sfdr }))
  if (p.pai && p.pai.length > 0) {
    const topics = p.pai.map((t) => x.say(`inv.dossier.eltif.topic.${t}` as MessageKey))
    lines.push(
      x.say('inv.dossier.eltif.preferences.pai', {
        topics: new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
          type: 'conjunction',
        }).format(topics),
      }),
    )
  }
  return lines.join(' ')
}

/** « 10:05 », in Paris, as the frame writes a change's time (D1 (suite) v37, B5). */
const clock = (at: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(at))
