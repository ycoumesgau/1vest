import { bandLabel, sectorLabel } from '@1vest/i18n'
import { COUNTRIES, NATIONALITIES, nationalityOf } from '@1vest/places'
import { clientKey } from '../../../../lib/contacts'
import { bo, type Holder, type InvestorFile, type Subscription } from '../../../../lib/core'
import {
  addressIn,
  addressText,
  adviserCallable,
  BAND_FIELDS,
  ENTRIES,
  enterable,
  entriesOf,
  entryOf,
  NO_SECTOR,
  NO_TIN_REASONS,
  ORIGINS,
  READ_COUNTS,
  REASON_MAX,
  startOf,
  taxCountryOf,
  WORK_STATUSES,
  withChoices,
} from '../../../../lib/enter'
import {
  bankHint,
  bankToday,
  byCode,
  doneText,
  ID_TYPES,
  identityStart,
  identityToday,
  orderPaymentNote,
  personToday,
  thirdToday,
} from '../../../../lib/enter-identity'
import { pieceWords } from '../../../../lib/enter-piece'
import { PROOF_TYPES, proofMonthsOf } from '../../../../lib/enter-proof'
import { READ_FOR } from '../../../../lib/enter-reading'
import { askOther, PIECE_FIELDS } from '../../../../lib/enter-sides'
import { parisDay } from '../../../../lib/holders'
import type { Words } from '../../../../lib/say'
import { adviserOf } from '../../../../lib/subjects'
import { EnterDialog, EnterDone } from '../../_parts/enter'
import { one, type Query } from '../../_parts/frame'

/** The entries the holder's file takes now, on an order that takes one (`[]` otherwise). */
export const enterEntries = (
  s: Pick<Subscription, 'status'>,
  file: Pick<InvestorFile, 'staffEnters'> | null,
) => {
  const offered = entriesOf(file?.staffEnters ?? [])
  return enterable(s.status, offered) ? offered : []
}

/** Whether the address opens « Saisir pour le compte de »: not while a paper form waits. */
export const enterOpen = (
  s: Pick<Subscription, 'status'>,
  file: Pick<InvestorFile, 'staffEnters'> | null,
  paper: boolean,
  query: Record<string, string | string[] | undefined>,
) => !!one(query.saisir) && !paper && enterEntries(s, file).length > 0

/** The statuses whose « Contrôle » holds line 12, which waits for the holder's confirmation. */
const CONTROLLED = ['under_review', 'info_requested']
/** What a piece received holds (core's `RECEIVED_PARTS`, its insurance certificate from #366), and a proof's nouns. */
const PARTS = [
  'letter',
  'invoice',
  'tax_notice',
  'insurance_certificate',
  'identity',
  'rib',
  'other',
] as const
const NOUNS = ['bill', 'notice', 'certificate'] as const

/** The note of an entry atop the buttons, where it has its own (D3 v128, v130). */
const NOTES: Record<string, string> = {
  residence: '.residence',
  phone: '.phone',
  work: '.work',
  means: '.means',
  origin: '.origin',
  tax: '.tax',
  identity: '.identity',
  bank: '.bank',
}

/** A text that follows « : » in a sentence: its first letter small (« salariée, pharmacienne »). */
const inline = (text: string) => text.charAt(0).toLocaleLowerCase('fr') + text.slice(1)

/** INV-43's labels of a band field, for the dialog's « Revenus et patrimoine » (D1's texts). */
const BAND_LABELS = {
  incomeBand: 'inv.file.situation.income',
  netWealthBand: 'inv.file.situation.wealth',
  financialAssetsBand: 'inv.file.situation.assets',
  debtServiceBand: 'inv.file.situation.debt',
} as const

/** A side missing, by the piece's type (D3 v137 `-identite-recto`): `back.identity_card`… */
const SIDE_TYPES = [
  'back.identity_card',
  'front.identity_card',
  'back.residence_permit',
  'front.residence_permit',
] as const

/**
 * « Saisir pour le compte de » (D3 v127, v128), opened by the page's address (`?saisir=`) when
 * the holder's file takes an entry; closing goes back to the page as it was.
 */
export async function EnterOpenDialog({
  s,
  holder,
  file,
  name,
  here,
  query,
  w,
}: {
  s: Subscription
  holder: Pick<Holder, 'person'> | null
  file: InvestorFile
  name: string
  here: string
  query: Awaited<Query>
  w: Words
}) {
  const { say, locale } = w
  // INV-43's bands and sectors are BO-94's: without them, the situation and the bands wait.
  const lists = await bo.fileChoices()
  const offered = withChoices(enterEntries(s, file), lists)
  const first = entryOf(one(query.saisir), offered)
  if (!first) return null
  const g = clientKey(holder) === '.f' ? 'f' : 'm'
  const names = locale === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
  const countries = COUNTRIES.map((c) => ({ value: c.iso2, label: names?.of(c.iso2) ?? c.name }))
  const countryName = (iso2: string) => countries.find((c) => c.value === iso2)?.label ?? iso2
  const statusLabel = (code: string) => say(`inv.file.status.${code}.${g}`) || code
  const choices = {
    statuses: WORK_STATUSES.map((value) => ({ value, label: statusLabel(value) })),
    sectors: (lists?.sectors ?? []).map((value) => ({ value, label: sectorLabel(value, locale) })),
    bands: BAND_FIELDS.map(([field, kind]) => ({
      field,
      label: say(BAND_LABELS[field]),
      options: (lists?.bands[kind] ?? []).map((value) => ({
        value,
        label: bandLabel(value, locale),
      })),
    })),
    origins: ORIGINS.map((value) => ({ value, label: say(`inv.decl.sof.${value}`) })),
    noSector: NO_SECTOR,
  }
  const today = (e: (typeof offered)[number], data: Record<string, unknown> | null) => {
    const d = data ?? {}
    const str = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : '')
    switch (e.form) {
      case 'phone':
        return str('phone')
          ? say('bo.enter.today.phone', { phone: str('phone') })
          : say('bo.enter.today.phone.none')
      case 'work': {
        if (!str('professionalStatus')) return say('bo.enter.today.work.none')
        const values = {
          status: inline(statusLabel(str('professionalStatus'))),
          profession: inline(str('profession')),
          sector: str('sector') ? sectorLabel(str('sector'), locale) : '',
        }
        return say(values.sector ? 'bo.enter.today.work' : 'bo.enter.today.work.nosector', values)
      }
      case 'origin': {
        const now = startOf(e, data).origins
        return now.length > 0
          ? say('bo.enter.today.origin', {
              origins: now.map((o) => inline(say(`inv.decl.sof.${o}`))).join(', '),
            })
          : say('bo.enter.today.origin.none')
      }
      case 'means':
        return ''
      case 'tax': {
        const rows = startOf(e, data).residences ?? []
        if (rows.length === 0) return say('bo.enter.today.tax.none')
        const residences = rows
          .map((r) =>
            r.mode === 'none'
              ? say('bo.enter.today.tax.notin', {
                  country: countryName(r.country),
                  reason: say(`bo.enter.tax.reason.${r.reason}`),
                })
              : say('bo.enter.today.tax.tin', { country: countryName(r.country), tin: r.tin }),
          )
          .join(say('bo.enter.today.tax.and'))
        return say('bo.enter.today.tax', { residences })
      }
      case 'identity':
        return identityToday(data, parisDay(), say)
      case 'bank':
        return bankToday(data, say)
      default: {
        const now = addressIn(e, data)
        return now
          ? say('bo.enter.today', { address: addressText(now, countryName) })
          : e.address === 'taxAddress' && d.sameAddress !== false
            ? say('bo.enter.today.same')
            : say('bo.enter.today.none')
      }
    }
  }
  const block = (kind: string | null) =>
    kind ? (file.blocks.find((b) => b.kind === kind)?.data ?? null) : null
  // The country of the tax address: its own, or the residence's when it is the same (rule 8).
  const taxCountry = taxCountryOf(block('tax_residence'), block('contact'))
  // « Benoît Lormel, son conseiller »: `core`'s name, or the partner's profiles.
  const adviser = adviserCallable(s) ? (await adviserOf(s)).name : null
  const nationalityName = (iso2: string) => {
    const n = nationalityOf(iso2)
    // « la nationalité italienne »: the French name small after its noun.
    return n ? (locale === 'en' ? n.en : n.fr.toLocaleLowerCase('fr')) : iso2
  }
  // The bank entry's line under its fields (D3 v133 `-banque`): the code, the task, the payment
  // as `core` acts on it, from the order's payments (read only when the entry is offered).
  const payments = offered.some((e) => e.form === 'bank') ? await bo.payments(s.id) : null
  const hint = bankHint(orderPaymentNote(s, payments), name, g, say, byCode(file))
  // The file's proof of address today, named by the address it proves (« à l'ancienne adresse,
  // 21 quai Pierre Scize »): the contact block's, when it names a piece.
  const contact = block('contact')
  const held = contact?.proof as { documentId?: unknown } | undefined
  const at = contact?.address as { line1?: unknown } | undefined
  const proofToday =
    typeof held?.documentId === 'string' && held.documentId
      ? typeof at?.line1 === 'string'
        ? at.line1
        : ''
      : null
  const months = proofMonthsOf(lists)
  // BO-94's kinds the save takes (`proofData`), or all of them when it lists none.
  const listed = (lists?.proofTypes ?? []).filter((t) =>
    (PROOF_TYPES as readonly string[]).includes(t),
  )
  const proofKinds: readonly string[] = listed.length ? listed : PROOF_TYPES
  const entries = offered.map((e) => {
    const data = block(e.block)
    const start = startOf(e, data)
    return {
      key: e.key,
      form: e.form,
      label: say(`bo.enter.entry.${e.key}`),
      legend: say(`bo.enter.legend.${e.key}`),
      today: today(e, data),
      start: start.fields,
      origins: start.origins,
      residences: start.residences,
      taxCountry: e.form === 'tax' ? taxCountry : undefined,
      ...(e.form === 'identity'
        ? {
            identity: identityStart(data),
            person: personToday(data, g, say),
            third: thirdToday(data, nationalityName, say),
          }
        : {}),
      // « Aujourd'hui : … » under each band (D3 v128 `-revenus`), or « inchangé » once the same.
      bandsToday:
        e.form === 'means'
          ? Object.fromEntries(
              BAND_FIELDS.map(([field]) => {
                const code = typeof data?.[field] === 'string' ? (data[field] as string) : ''
                return [
                  field,
                  {
                    code,
                    other: code
                      ? say('bo.enter.today.band', { band: inline(bandLabel(code, locale)) })
                      : say('bo.enter.today.band.none'),
                    same: say('bo.enter.today.band.same'),
                  },
                ]
              }),
            )
          : undefined,
      hint:
        e.form === 'work'
          ? say('bo.enter.work.hint', {
              executive: statusLabel('executive'),
              notWorking: statusLabel('not_working'),
              student: statusLabel('student'),
            })
          : e.form === 'means'
            ? // « Six tranches par question » (D3 v128) only while BO-94 holds six for each.
              say(
                BAND_FIELDS.every(([, kind]) => lists?.bands[kind]?.length === 6)
                  ? 'bo.enter.means.hint'
                  : 'bo.enter.means.hint.any',
              )
            : e.form === 'phone'
              ? say(`bo.enter.phone.hint.${g}`)
              : e.form === 'origin'
                ? say(`bo.enter.origin.hint.${g}`)
                : e.form === 'tax'
                  ? say(`bo.enter.tax.hint.${g}`)
                  : e.form === 'bank'
                    ? hint
                    : undefined,
      // `core` reads what each entry takes (#344, D3 v137); the tax address is drawn unread.
      read: READ_FOR.includes(e.key),
      after: e.key === 'tax_address' ? say(`bo.enter.tax.${g}`) : undefined,
      // D3 v137 `-justificatif`, v138 `-etats` 7: the file's proof today, at the address it
      // holds, or none; the note once a proof received goes with the new address.
      proof:
        e.key === 'residence'
          ? {
              today:
                proofToday === null
                  ? say('bo.enter.proof.today.none')
                  : proofToday
                    ? say('bo.enter.proof.today', { line1: proofToday })
                    : say('bo.enter.proof.today.some'),
              note: say(
                // D3 v139 state 7: with no proof on the file, it proves the address, replacing none.
                `bo.enter.note.residence.proof${proofToday === null ? '.new' : ''}${CONTROLLED.includes(s.status) ? '.control' : ''}`,
                { name },
              ),
            }
          : undefined,
      // D3 v130: a new residence address asks a proof of address, which no e-mail is.
      note: say(
        `bo.enter.note${NOTES[e.key] ?? ''}${CONTROLLED.includes(s.status) ? '.control' : ''}`,
        { name },
      ),
      // « Une pièce reçue, sans champ » (D3 v136 `-piece`): its own notes, title and button.
      ...(e.form === 'none' ? pieceWords(say, g, name, holder?.person ?? null) : {}),
    }
  })
  const pair = <T extends string>(key: string, of: readonly T[]) =>
    Object.fromEntries(of.map((k) => [k, say(`${key}.${k}`)])) as Record<T, string>
  const sources = ['email', 'post'] as const
  return (
    <EnterDialog
      subscription={s.id}
      close={here}
      entries={entries}
      first={first.key}
      countries={countries}
      nationalities={NATIONALITIES.map((n) =>
        locale === 'en'
          ? { value: n.iso2, label: n.en }
          : { value: n.iso2, label: n.fr, aliases: n.frMasculine === n.fr ? [] : [n.frMasculine] },
      )}
      choices={choices}
      max={REASON_MAX}
      locale={locale}
      words={{
        identity: {
          type: say('inv.file.identity.type'),
          types: pair('inv.file.identity.type', ID_TYPES),
          number: say('inv.file.identity.number'),
          issuingCountry: say('inv.file.identity.country'),
          issuedOn: say('inv.file.identity.issued'),
          expiresOn: say('inv.file.identity.expires'),
          dayPlaceholder: say('bo.enter.received.placeholder'),
          civility: say('inv.file.identity.civility'),
          civilities: { Mme: say('inv.civility.Mme'), 'M.': say('inv.civility.M') },
          lastName: say('inv.file.identity.last'),
          birthName: say('inv.file.identity.birthname'),
          firstNames: say('inv.file.identity.first'),
          firstNamesHelp: say('bo.enter.identity.first.help'),
          birthDate: say('inv.file.identity.born'),
          nationality: say('inv.file.identity.nationality'),
          other: say(`bo.enter.identity.other.${g}`),
          yes: say('inv.yes'),
          no: say('inv.no'),
          nationality2: say('inv.file.identity.other.nationality'),
        },
        bank: {
          iban: say('inv.file.bank.iban'),
          bic: say('inv.file.bank.bic'),
          accountHolder: say('inv.file.bank.holder'),
          joint: say('inv.file.bank.joint'),
        },
        filedSides: { one: say('bo.enter.file.filed.one'), two: say('bo.enter.file.filed.two') },
        tax: {
          ranks: [1, 2, 3, 4, 5].map((n) => say(`bo.enter.tax.rank.${n}`)),
          remove: say('bo.enter.tax.remove'),
          country: say('bo.enter.tax.country'),
          tin: say('bo.enter.tax.tin'),
          has: say('bo.enter.tax.tin.has'),
          none: say('bo.enter.tax.tin.none'),
          // Filled on the client, with the country chosen: the keys keep their braces.
          tinIn: say('bo.enter.tax.tin.in', { in: '{{in}}' }),
          tinFrance: say('bo.enter.tax.tin.fr'),
          reason: say('bo.enter.tax.reason'),
          reasons: pair('bo.enter.tax.reason', NO_TIN_REASONS),
          detail: say('bo.enter.tax.reason.detail'),
          add: say('bo.enter.tax.add'),
          count: say('bo.enter.tax.count', { count: '{{count}}' }),
          elsewhere: say('bo.enter.tax.elsewhere', { country: '{{country}}' }),
          elsewherePlural: say('bo.enter.tax.elsewhere.plural', { country: '{{country}}' }),
          elsewhereText: say(`bo.enter.tax.elsewhere.${g}`, {
            here: '{{here}}',
            there: '{{there}}',
          }),
        },
        title: say('bo.enter.title'),
        lead: say('bo.off.lead', {
          reference: s.reference,
          name,
          status: say(`status.backoffice.${s.status}`),
        }),
        what: say('bo.enter.what'),
        whatHelp: say(`bo.enter.what.help.${g}${s.channel === 'direct' ? '.direct' : ''}`, {
          name,
        }),
        source: say('bo.enter.source'),
        sources: pair('bo.enter.source', [...sources, 'phone'] as const),
        callee: say('bo.enter.callee'),
        callees: {
          client: name,
          // An adviser follows the order: « Benoît Lormel, son conseiller ».
          ...(adviser ? { adviser: say('bo.enter.callee.adviser', { adviser }) } : {}),
        },
        calledOn: say('bo.enter.called.on'),
        calledAt: say('bo.enter.called.at'),
        calledAtPlaceholder: say('bo.enter.called.at.placeholder'),
        call: say('bo.enter.call'),
        drop: pair('bo.enter.drop', sources),
        over: say('bo.enter.drop.over'),
        hint: pair('bo.enter.drop.hint', sources),
        read: pair('bo.enter.file.read', READ_COUNTS),
        // D3 v138 `-justificatif-etats`, 9: what the piece holds, before what was read.
        contents: {
          many: say('bo.enter.file.contents', { n: '{{n}}', parts: '{{parts}}', read: '{{read}}' }),
          one: say('bo.enter.file.contents.one', { parts: '{{parts}}', read: '{{read}}' }),
          none: say('bo.enter.file.contents.none', { parts: '{{parts}}', read: '{{read}}' }),
        },
        parts: pair('bo.enter.file.part', PARTS),
        proof: {
          legend: say('bo.enter.proof.legend'),
          type: say('bo.enter.proof.type'),
          // Named as in her space (D3 v138: D1's names).
          types: proofKinds.map((value) => ({
            value,
            label: say(`inv.file.contact.proof.${value}`) || value,
          })),
          typeChoose: say('bo.enter.proof.type.choose'),
          // A home insurance certificate held to its own months is said apart (BO-94).
          typeHelp:
            months.homeInsurance === months.bills
              ? say('bo.enter.proof.type.help', { months: String(months.bills) })
              : say('bo.enter.proof.type.help.insurance', {
                  months: String(months.bills),
                  insurance: String(months.homeInsurance),
                }),
          date: say('bo.enter.proof.date'),
          datePlaceholder: say('bo.enter.received.placeholder'),
          ages: {
            fresh: say('bo.enter.proof.date.valid', { months: '{{months}}' }),
            old: say('bo.enter.proof.date.old', { date: '{{date}}', months: '{{months}}' }),
            any: say('bo.enter.proof.date.any'),
          },
          old: say(`bo.enter.proof.old${CONTROLLED.includes(s.status) ? '.control' : ''}`, {
            name,
          }),
          notes: {
            matches: say('bo.enter.proof.matches', { of: '{{of}}' }),
            none: say('bo.enter.proof.none', { of: '{{of}}' }),
            'name.false': say(`bo.enter.proof.name.false.${g}`, { on: '{{on}}' }),
            'address.false': say('bo.enter.proof.address.false', { on: '{{on}}' }),
            'name.only': say(`bo.enter.proof.name.only.${g}`, { of: '{{of}}' }),
            'address.only': say('bo.enter.proof.address.only', { of: '{{of}}' }),
            'name.unknown': say('bo.enter.proof.name.unknown'),
            'address.unknown': say('bo.enter.proof.address.unknown'),
            nameRead: say(`bo.enter.proof.name.false.read.${g}`, {
              on: '{{on}}',
              name: '{{name}}',
            }),
            addressRead: say('bo.enter.proof.address.false.read', {
              on: '{{on}}',
              address: '{{address}}',
            }),
          },
          of: pair('bo.enter.proof.of', NOUNS),
          on: pair('bo.enter.proof.on', NOUNS),
          read: {
            sentence: say('bo.enter.read.proof', { proof: '{{proof}}' }),
            types: pair('bo.enter.read.proof', PROOF_TYPES),
            on: say('bo.enter.read.proof.on', { date: '{{date}}' }),
            name: say('bo.enter.read.proof.name', { name }),
            nameRead: say('bo.enter.read.proof.name', { name: '{{name}}' }),
            nameOther: say('bo.enter.read.proof.name.other'),
            here: say('bo.enter.read.proof.here'),
            hereRead: say('bo.enter.read.proof.here.read', { address: '{{address}}' }),
            hereOther: say('bo.enter.read.proof.here.other'),
          },
          months,
          today: parisDay(),
        },
        filed: say('bo.enter.file.filed'),
        filing: say('bo.enter.file.filing'),
        view: say('bo.enter.file.view'),
        fileError: pair('bo.enter.file.error', [
          'daily_cap',
          'content',
          'failed',
          'removed',
        ] as const),
        readTitle: pair('bo.enter.read.title', [
          ...sources,
          'piece',
          'front',
          'back',
          'rib',
          'notice',
        ] as const),
        readN: pair('bo.enter.file.read.n', ['one', 'many'] as const),
        readSides: say('bo.enter.file.read.sides'),
        sides: pair('bo.enter.file.side', ['one', 'two', 'front', 'back'] as const),
        // D3 v137 `-identite-recto`: a card or a permit received on one side.
        side: {
          missing: pair('bo.enter.side.missing', SIDE_TYPES),
          text: Object.fromEntries(
            SIDE_TYPES.map((k) => [k, say(`bo.enter.side.text.${k}`, { name })]),
          ) as Record<(typeof SIDE_TYPES)[number], string>,
          ask: (() => {
            const href = askOther(s)
            return href ? { href, label: say('bo.sub.request') } : null
          })(),
          colon: say('bo.enter.side.ask'),
          stop: say('bo.enter.side.stop'),
          drop: pair('bo.enter.side.drop', ['front', 'back'] as const),
          hint: say('bo.enter.side.hint'),
          pending: pair('bo.enter.side.pending', ['front', 'back'] as const),
          why: pair('bo.enter.side.why', SIDE_TYPES),
          face: pair('bo.enter.side.face', ['front', 'back'] as const),
          filed: pair('bo.enter.side.filed', ['front', 'back'] as const),
          unread: {
            front: pair('bo.enter.side.unread.front', PIECE_FIELDS),
            back: pair('bo.enter.side.unread.back', PIECE_FIELDS),
          },
          again: pair('bo.enter.side.again', ['front', 'back'] as const),
        },
        // D3 v137: the words of « Lu dans … » for each entry, filled once read.
        reads: {
          means: pair('bo.enter.read.means', [
            'incomeBand',
            'netWealthBand',
            'financialAssetsBand',
            'debtServiceBand',
          ] as const),
          debtNone: say('bo.enter.read.means.debt.none'),
          quote: say('bo.enter.read.quote'),
          tax: say('bo.enter.read.tax'),
          taxNoTin: say('bo.enter.read.tax.none'),
          taxNotice: say('bo.enter.read.tax.notice'),
          idPiece: say('bo.enter.read.id.piece'),
          idIssued: pair('bo.enter.read.id.issued', ['f', 'm'] as const),
          idOn: say('bo.enter.read.id.on'),
          idIssuedOn: pair('bo.enter.read.id.issued.on', ['f', 'm'] as const),
          idExpires: say('bo.enter.read.id.expires'),
          idOther: {
            front: pair('bo.enter.read.id.other.front', PIECE_FIELDS),
            back: pair('bo.enter.read.id.other.back', PIECE_FIELDS),
          },
          idBorn: pair('bo.enter.read.id.born', ['f', 'm'] as const),
          idAt: say('bo.enter.read.id.at'),
          idNationality: say('bo.enter.read.id.nationality'),
          iban: say('bo.enter.read.iban'),
          bic: say('bo.enter.read.bic'),
          holder: say('bo.enter.read.holder'),
          sent: say('bo.enter.read.sent.email'),
          sentAt: say('bo.enter.read.sent.at.email'),
          dated: say('bo.enter.read.sent.post'),
        },
        // The values are filled on the client, once read: the keys keep their braces.
        readAddress: say('bo.enter.read.address', { address: '{{address}}' }),
        readSent: {
          email: say('bo.enter.read.sent.email', { date: '{{date}}' }),
          post: say('bo.enter.read.sent.post', { date: '{{date}}' }),
        },
        readSource: say('bo.enter.read.source'),
        empty: say('bo.enter.read.empty'),
        emptyText: say('bo.enter.read.empty.text'),
        unavailable: say('bo.enter.read.unavailable'),
        unavailableText: say('bo.enter.read.unavailable.text'),
        line1: say('bo.enter.line1'),
        line1Placeholder: say('bo.enter.line1.placeholder'),
        line2: say('bo.enter.line2'),
        line2Placeholder: say('bo.enter.line2.placeholder'),
        postalCode: say('bo.enter.postalCode'),
        city: say('bo.enter.city'),
        country: say('bo.enter.country'),
        phone: say('bo.enter.legend.phone'),
        profession: say('inv.file.situation.profession'),
        sector: say('inv.file.situation.sector'),
        company: say('inv.file.situation.company'),
        other: say('inv.file.situation.other'),
        help: pair('bo.enter.help', ['drop', 'reading', 'hand', 'call'] as const),
        received: say('bo.enter.received'),
        receivedPlaceholder: say('bo.enter.received.placeholder'),
        reason: say('bo.enter.reason'),
        reasonHelp: say('bo.enter.reason.help'),
        why: say('bo.enter.why'),
        whyPiece: say('bo.enter.why.piece'),
        submit: say('bo.enter.submit'),
        close: say('bo.close'),
      }}
    />
  )
}

/**
 * The entry saved, said in a toast (D3 v127 `BO-21-saisir-enregistree`): `?fait=enter.{key}`; the
 * piece alone classed, by the title she reads (D3 v136 `-piece-classee`): `&piece={documentId}`.
 */
export async function EnterSaved({
  s,
  holder,
  file,
  name,
  here,
  query,
  w,
}: {
  s: Pick<Subscription, 'status' | 'holderId'>
  holder: Pick<Holder, 'person'> | null
  file: Pick<InvestorFile, 'status'> | null
  name: string
  here: string
  query: Awaited<Query>
  w: Words
}) {
  const said = one(query.fait)?.match(/^enter\.(\w+)(\.proof)?$/)
  const key = said?.[1]
  if (!key || !ENTRIES.some((e) => e.key === key)) return null
  const g = clientKey(holder) === '.f' ? 'f' : 'm'
  if (key === 'piece') {
    // Its title as `core` keeps it, read back: never a text the address could carry.
    const id = one(query.piece)
    const docs = id && s.holderId ? ((await bo.holderDocuments(s.holderId)) ?? []) : []
    const doc = docs.find((d) => d.id === id)
    // A piece still held was not classed: a link naming it says nothing.
    if (doc && !doc.publishedAt) return null
    const title = doc?.title
    return (
      <EnterDone
        title={w.say('bo.enter.done.piece')}
        text={
          title
            ? w.say(`bo.enter.done.text.piece.${g}`, { title, name })
            : w.say(`bo.enter.done.text.piece.none.${g}`, { name })
        }
        close={here}
        locale={w.locale}
      />
    )
  }
  return (
    <EnterDone
      title={w.say(`bo.enter.done.${key}`) || w.say('bo.done.saved')}
      text={w.say(doneText(key, g, file, !!said?.[2]), {
        name,
        status: w.say(`status.backoffice.${s.status}`),
      })}
      close={here}
      locale={w.locale}
    />
  )
}

/** Whether the page's banner leaves `?fait=` to the toast. */
export const enterSaid = (query: Record<string, string | string[] | undefined>) =>
  /^enter\./.test(one(query.fait) ?? '')
