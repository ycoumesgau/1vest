import type { MessageKey } from '@1vest/i18n'
import { COUNTRIES, countryOf } from '@1vest/places'
import {
  AdviserCard,
  Badge,
  ButtonLink,
  Icon,
  type IconName,
  IllustrationSlot,
  KeyValue,
  List,
  ListItem,
  Mark,
  OwnerBadge,
  StatusBanner,
  StatusTimeline,
  type TimelineStep,
} from '@1vest/ui'
import NextLink from 'next/link'
import { notFound, redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import {
  confirmBlocks,
  confirmFile,
  filePiece,
  preparePiece,
  requestFileCode,
  saveBlock,
  searchAddress,
} from '@/components/file/actions'
import { IdentityStep } from '@/components/file/steps/identity-step'
import { SituationStep } from '@/components/file/steps/situation-step'
import { TaxEdit, taxTexts } from '@/components/file/steps/tax-step'
import { type RestCard, Update, type UpdateTexts } from '@/components/update'
import { DiscardChanges, EditBadge } from '@/components/update-open'
import { api, type Block, type FileUpdate, holderId, type Requirement } from '@/lib/core'
import { theCountry } from '@/lib/country-in'
import { ENTERED_CODE, groupedIban } from '@/lib/dossier'
import {
  CONTACT,
  changeShape,
  dayInParis,
  editFirstOf,
  editParts,
  hers,
  hourSaid,
  partOf,
  reviewOf,
  situationComplete,
  todayInParis,
  UPDATE,
} from '@/lib/dossier-edits'
import { enteredMeta } from '@/lib/entered'
import { dataOf } from '@/lib/file-step'
import { sayer, type Texts } from '@/lib/text'
import { confirmUnchanged } from '../actions'
import { cancelUpdate, discardBlock, readProof } from './actions'

/** « confirme ces quatre parties »: the count in words, as the frame writes it. */
const IN_WORDS: Record<string, readonly string[]> = {
  fr: ['zéro', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six'],
  en: ['zero', 'one', 'two', 'three', 'four', 'five', 'six'],
}

/** « 00 00 000 000 017 »: a French tax number (thirteen digits) as the frame groups it. */
const groupedTin = (country: string | undefined, tin: string) =>
  country === 'FR' && /^\d{13}$/.test(tin)
    ? `${tin.slice(0, 2)} ${tin.slice(2, 4)} ${tin.slice(4, 7)} ${tin.slice(7, 10)} ${tin.slice(10)}`
    : tin

/** « Modifier » on a part edited on its page comes back here once saved (#974). */
const back = (page: string) => `${page}?retour=${encodeURIComponent(UPDATE)}`

/** The items a holder still owes (`core`'s `OWED`). */
const OWED = ['requested', 'rejected']
const PROOF_TYPES = [
  'energy_bill',
  'water_bill',
  'internet_or_landline_bill',
  'tax_notice',
  'home_insurance',
] as const

/** The latest item of a kind, as `core` lists the file's. */
const itemOf = (requirements: readonly Requirement[], kind: string) =>
  requirements
    .filter((r) => r.kind === kind)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null

/** Confirmed by her, or entered by her, since the update opened. */
const confirmedSince = (block: Block | undefined, since: string) =>
  Boolean(
    block &&
      ((block.confirmedByHolderAt && block.confirmedByHolderAt >= since) ||
        (block.source === 'holder' && block.createdAt >= since)),
  )

const line = (a: Record<string, unknown> | undefined, name: (iso: string) => string) => {
  if (!a) return null
  const text = (k: string) => (typeof a[k] === 'string' ? (a[k] as string) : '')
  const place = [text('postalCode'), text('city')].filter(Boolean).join(' ')
  const country = text('country') && text('country') !== 'FR' ? name(text('country')) : ''
  return [text('line1'), place, country].filter(Boolean).join(', ') || null
}

/**
 * INV-106 « Mise à jour de vos informations » (S-E; D1 v228 `MiseAJour`, `MiseAJourCode`,
 * `MiseAJourEnvoyee`, `MiseAJourRevue`, `MMiseAJour`): where the profile's « Continuer », the
 * file's « Mettre à jour » and the home's lead. A change declared asks its blocks; a review with
 * no change asks the piece that expires and a confirmation of the rest; sent, the update reads
 * as in review. A file with no update goes back to INV-101.
 */
export default async function UpdatePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  // From INV-101's « Modifier » on her situation (#920 lot 5): its editor, open on arrival.
  const editFirst = editFirstOf(await searchParams)
  const x = await sayer()
  const holder = await holderId()
  if (!holder) notFound()
  const [file, owner] = await Promise.all([api.file(holder), api.holder(holder)])
  if (!file) notFound()
  const update = file.update
  if (!update) redirect('/profil/dossier')

  const g = owner?.person?.civility === 'Mme' ? 'f' : 'm'
  const say = (key: string, vars?: Record<string, string>) => x.say(key as MessageKey, vars)
  const names = x.l === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
  const name = (iso: string) => names?.of(iso) ?? countryOf(iso)?.name ?? iso
  const countries = COUNTRIES.map((c) => ({ value: c.iso2, label: name(c.iso2) }))
  const the = (iso: string) => theCountry(iso, name(iso), x.l)
  const blockOf = (kind: string) => file.blocks.find((b) => b.kind === kind)
  const firm = owner?.adviserFirm?.name
  const adviser = owner?.referent?.name
  const city = owner?.adviserFirm?.city

  const mail = owner?.referent?.email
  // Under 600 px, the page goes without it (D1 v228 `MMiseAJour`). « Appeler » waits for an
  // adviser's number, which `core` does not hold (#176).
  const adviserCard =
    adviser && firm ? (
      <div className="inv-update__adviser">
        <AdviserCard
          name={adviser}
          title={city ? x.say('inv.adviser.title.city', { city }) : x.say('inv.adviser.title')}
          firm={firm}
          color={
            firm === owner?.adviserFirm?.name ? (owner?.adviserFirm?.color ?? undefined) : undefined
          }
          actions={
            mail ? (
              <ButtonLink href={`mailto:${mail}`} variant="secondary" size="sm" icon="mail">
                {x.say('inv.adv.write')}
              </ButtonLink>
            ) : undefined
          }
          locale={x.l}
        />
      </div>
    ) : null
  const change = update.change
  const contact = dataOf(file.blocks, 'contact')
  // The proof a declared change asks, and the address saved with it.
  const proofItem = itemOf(file.requirements, 'proof_of_address')
  const proof = contact.proof as { type?: string; date?: string; documentId?: string } | undefined
  const contactDone = Boolean(
    proofItem &&
      !OWED.includes(proofItem.status) &&
      proofItem.documentId &&
      proof?.documentId === proofItem.documentId,
  )
  // A new home address she declared in her own update, its proof given (#1003, D1 suite v19
  // `MiseAJourOuverte`): her changes' list, « Nouvelle adresse : … · déclarée le … ». A new
  // country (the tax residence to redo) or a proof still owed walk the move (D1 v232).
  const ownMove = Boolean(change && update.edit && change.kind === 'address' && contactDone)
  // What changed since the update opened (#974): served to the holder alone (`known`), anyone's
  // save in `changes`, hers alone « Modifiée » with its line. A part's last save names it: the
  // PEP status is saved with the tax residence, on one page (`partOf`).
  const known = update.changes !== undefined
  // An update she opened herself that no cancel undoes any more says why, before any click, in
  // place of « Rien à changer finalement ? » (#1003, D1 suite v19 `MiseAJourOuverte`).
  const keptSay = update.edit && update.kept ? x.say(`inv.update.open.final.${update.kept}`) : null
  const changes = update.changes ?? []
  const mine = hers(changes)
  // Opened from « Résidence fiscale et statut » (#954, D1 suite v12 `MiseAJourFiscalite`).
  const taxEdit = update.edit === 'tax_residence'
  const pep = dataOf(file.blocks, 'pep_status')
  // Certified in this update: the tax block saved since it opened, the box ticked. The former
  // certification does not cover what she changes now (D1 suite v12: the box starts unticked).
  const taxCertified =
    taxEdit &&
    mine.some((c) => c.kind === 'tax_residence') &&
    dataOf(file.blocks, 'tax_residence').selfCertification === true
  // Her PEP answer changed in it: compliance reviews the declaration (« Et ensuite ? »).
  const pepChanged = mine.some(
    (c) => c.kind === 'pep_status' && c.fields.some((f) => f === 'isPep' || f === 'closeToPep'),
  )
  const changeOf = (kind: string) => mine.filter((c) => partOf(c.kind) === kind).at(-1)
  const today = todayInParis()
  const when = (at: string) =>
    dayInParis(at) === today
      ? x.say('inv.update.open.at', { time: hourSaid(at, x.l) })
      : x.say('inv.update.open.on', { date: x.day(at) })
  const changedIn = (
    rest: RestCard | null,
    kind: string,
    gender: 'f' | 'm' | 'p',
  ): RestCard | null => {
    const saved = changeOf(kind)
    if (!rest || !saved) return rest
    const shape = kind === 'contact' ? changeShape(saved.fields) : 'other'
    const home = line(contact.address as Record<string, unknown> | undefined, name)
    return {
      ...rest,
      changedMeta:
        shape === 'phone' && typeof contact.phone === 'string'
          ? x.say('inv.update.open.phone', { phone: contact.phone, when: when(saved.savedAt) })
          : shape === 'address' && home
            ? ownMove && change
              ? x.say('inv.update.open.address.declared', {
                  address: home,
                  date: x.day(change.declaredOn),
                })
              : x.say('inv.update.open.address', { address: home, when: when(saved.savedAt) })
            : kind === 'bank_details'
              ? x.say('inv.update.open.account', { meta: rest.meta, when: when(saved.savedAt) })
              : say(`inv.update.open.other.${gender}`, {
                  meta: rest.meta,
                  when: when(saved.savedAt),
                }),
    }
  }
  const tax = dataOf(file.blocks, 'tax_residence')
  // Past its date (D1 v232 `MiseAJourRetard`): said in the past, its banner a padlock's.
  const late = file.status === 'restricted'
  const lateBanner = (body: string) =>
    update.answerBy
      ? late
        ? {
            title: x.say('inv.update.late', { date: x.day(update.answerBy) }),
            body: x.say('inv.update.late.body'),
            late: true,
          }
        : { title: x.say('inv.update.answer', { date: x.day(update.answerBy) }), body }
      : null

  // « Le reste de votre dossier »: what the update does not change, confirmed one by one.
  const identity = dataOf(file.blocks, 'identity')
  const idDoc = identity.idDocument as
    | { type?: string; number?: string; expiresOn?: string }
    | undefined
  const person = owner?.person
  const fullName = [
    identity.civility === 'Mme' ? x.say('inv.civility.Mme') : x.say('inv.civility.M'),
    typeof identity.firstNames === 'string' ? identity.firstNames : person?.firstNames,
    (typeof identity.lastName === 'string' ? identity.lastName : (person?.lastName ?? ''))
      .toString()
      .toUpperCase(),
  ]
    .filter(Boolean)
    .join(' ')
  const pieceName =
    idDoc?.type === 'passport'
      ? x.say('inv.file.identity.type.passport')
      : x.say('inv.file.identity.type.identity_card')
  // « 03/04/1984, à Lyon (69) », as the summary writes it (INV-48).
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  const birthPlace =
    identity.birthCountry === 'FR'
      ? [
          text(identity.birthPlace),
          identity.birthDepartment ? `(${text(identity.birthDepartment)})` : '',
        ]
          .filter(Boolean)
          .join(' ')
      : [text(identity.birthPlace), identity.birthCountry ? name(text(identity.birthCountry)) : '']
          .filter(Boolean)
          .join(', ')
  const born = [identity.birthDate ? x.day(text(identity.birthDate)) : '', birthPlace]
    .filter(Boolean)
    .join(x.say('inv.recap.born.at'))
  const wealth = blockOf('wealth_and_source_of_funds')
  const bank = dataOf(file.blocks, 'bank_details')
  const card = (
    kind: string,
    id: string,
    title: string,
    icon: IconName,
    meta: string,
    gender: 'f' | 'm' | 'p',
    edit: string | null,
    editor?: ReactNode,
  ): RestCard | null => {
    const block = blockOf(kind)
    if (!block) return null
    const on = block.confirmedByHolderAt ?? block.createdAt
    return {
      id,
      blockIds: [block.id],
      title,
      icon,
      meta,
      done: confirmedSince(block, update.since),
      changed: block.source === 'holder' && block.createdAt >= update.since,
      doneText: say(`inv.update.rest.on.${gender}`, { date: x.day(on) }),
      nowText: say(`inv.update.rest.now.${gender}`),
      edit,
      editor,
    }
  }
  const identityCard = card(
    'identity',
    'u-identity',
    x.say('inv.update.rest.identity'),
    'id-card',
    idDoc?.expiresOn
      ? x.say('inv.update.rest.id', {
          name: fullName,
          piece: pieceName,
          date: x.day(idDoc.expiresOn),
        })
      : fullName,
    'f',
    null,
    // « Modifier » opens INV-41 in place (D1 v228).
    <IdentityStep inline={{}} />,
  )
  // « Salariée. Revenus, patrimoine et placements déclarés le … » (D1 v228 `MiseAJour`).
  const job =
    typeof wealth?.data?.professionalStatus === 'string'
      ? say(`inv.file.status.${wealth.data.professionalStatus}.${g}`)
      : null
  const situationCard = card(
    'wealth_and_source_of_funds',
    'u-situation',
    x.say('inv.update.rest.situation'),
    'person',
    wealth
      ? [job && `${job}.`, x.say('inv.update.rest.declared', { date: x.day(wealth.createdAt) })]
          .filter(Boolean)
          .join(' ')
      : '',
    'f',
    null,
    // « Modifier » opens INV-43 in place (D1 v228).
    <SituationStep inline />,
  )
  const bankCard = enteredCard(
    card(
      'bank_details',
      'u-bank',
      x.say('inv.update.rest.bank'),
      'bank',
      typeof bank.iban === 'string'
        ? x.say('inv.update.rest.iban', { iban: groupedIban(bank.iban) })
        : '',
      'p',
      back('/dossier/banque'),
    ),
    blockOf('bank_details'),
    x,
  )
  // « Et ensuite ? »: a change or a review asks her part by a date; an update she opened to change
  // her situation (#958) leaves the file valid meanwhile, its date said only once it is past.
  // Its review date come during it (#974, `edited`): she finishes it and confirms the rest.
  type Course = 'change' | 'review' | 'edit' | 'edited'
  const timeline = (course: Course): TimelineStep[] => [
    {
      label: x.say(
        course === 'edit'
          ? taxEdit
            ? 'inv.update.next.you.edit.tax'
            : 'inv.update.next.you.edit.situation'
          : course === 'edited'
            ? 'inv.update.next.you.edit.review'
            : course === 'review'
              ? 'inv.update.next.you.review'
              : 'inv.update.next.you',
      ),
      state: 'current',
      meta: update.answerBy
        ? x.say(late ? 'inv.update.late.since' : 'inv.update.next.before', {
            date: x.day(update.answerBy),
          })
        : course === 'edit'
          ? x.say(taxEdit ? 'inv.update.next.you.edit.tax.meta' : 'inv.update.next.you.edit.meta')
          : undefined,
      extra: <OwnerBadge owner="me" locale={x.l} />,
    },
    {
      label: x.say(
        course === 'edit'
          ? taxEdit
            ? pepChanged
              ? 'inv.update.next.team.edit.tax.pep'
              : 'inv.update.next.team.edit.tax'
            : 'inv.update.next.team.edit.situation'
          : course === 'edited'
            ? 'inv.update.next.team.edit.review'
            : course === 'review'
              ? 'inv.update.next.team.review'
              : 'inv.update.next.team',
      ),
      state: 'todo',
      meta: x.say(
        course === 'edit'
          ? 'inv.update.next.team.edit.meta'
          : course === 'edited'
            ? 'inv.update.next.team.edit.review.meta'
            : 'inv.update.next.team.meta',
      ),
    },
    {
      label: x.say('inv.update.next.done'),
      state: 'todo',
      meta: say(
        adviserCard ? `inv.update.next.done.meta.${g}` : `inv.update.next.done.meta.direct.${g}`,
      ),
    },
  ]
  const side = (course: Course) => (
    <div className="inv-stack inv-gap16">
      <StatusTimeline title={x.say('inv.update.next')} steps={timeline(course)} locale={x.l} />
      {/* No « Sans réponse de votre part » for an update she opened herself (#958). */}
      {update.answerBy && course !== 'edit' && (
        <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-sans">
          <h2 className="iv-t-headline" id="h-sans">
            {x.say('inv.update.silent')}
          </h2>
          <p className="iv-t-footnote inv-flat">
            {late
              ? say(
                  adviserCard
                    ? `inv.update.silent.late.${g}`
                    : `inv.update.silent.late.direct.${g}`,
                  { date: x.day(update.answerBy) },
                )
              : x.say(adviserCard ? 'inv.update.silent.body' : 'inv.update.silent.body.direct', {
                  date: x.day(update.answerBy),
                })}
          </p>
        </section>
      )}
      {adviserCard}
    </div>
  )
  const code = {
    title: x.say('inv.update.code.title'),
    lead: x.say('inv.update.code.lead'),
    body:
      change?.kind === 'country'
        ? x.say('inv.update.code.country', { country: the(change.residenceCountry) })
        : x.say('inv.update.code.plain'),
    label: x.say('inv.update.code.label'),
    sent: x.say('inv.update.code.sent'),
    resend: x.say('inv.recap.code.resend'),
    wrong: {
      one: x.say('inv.recap.code.wrong.one'),
      other: x.say('inv.recap.code.wrong.other'),
    },
    attempts: {
      title: x.say('inv.recap.code.attempts.title'),
      body: x.say('inv.recap.code.attempts'),
    },
    expired: {
      title: x.say('inv.recap.code.expired.title'),
      body: x.say('inv.recap.code.expired'),
    },
  }
  const common = {
    state: {
      todo: x.say('inv.update.todo'),
      confirm: x.say('inv.update.confirm.state'),
      done: x.say('inv.update.done'),
    },
    contact: x.say('inv.update.contact'),
    home: x.say('inv.update.home'),
    homePending: x.say('inv.update.home.pending'),
    homeRead: x.say('inv.update.home.read'),
    homeCheck: x.say('inv.update.home.check'),
    homeSave: x.say('inv.update.home.save'),
    checkedNow: x.say('inv.update.checked.now'),
    proof: x.say('inv.update.proof'),
    proofBy: x.say('inv.update.proof.by'),
    proofReading: x.say('inv.update.proof.reading'),
    proofUnread: x.say('inv.update.proof.unread'),
    taxAddress: x.say('inv.update.tax'),
    phone: x.say('inv.update.phone'),
    edit: x.say('inv.update.rest.edit'),
    close: x.say('inv.close'),
    taxBlock: x.say('inv.update.taxBlock'),
    rest: x.say('inv.update.rest'),
    confirm: x.say('inv.update.rest.confirm'),
    restFailed: x.say('inv.update.rest.failed'),
    bar: { send: x.say('inv.update.send'), hint: x.say('inv.update.send.hint') },
    code,
    failed: x.say('inv.update.failed'),
  }
  const actions = {
    confirmBlocks,
    requestCode: requestFileCode.bind(null, file.id),
    confirmFile: confirmFile.bind(null, file.id),
    sent: '/profil/dossier/mise-a-jour',
  }

  // The blocks a review, or a move within France, confirms as they stand.
  const contactCard = card(
    'contact',
    'u-contact',
    x.say('inv.update.rest.contact'),
    'home',
    [line(contact.address as Record<string, unknown> | undefined, name), contact.phone]
      .filter(Boolean)
      .join(' · '),
    'f',
    back('/dossier/coordonnees'),
  )
  const firstTax = (Array.isArray(tax.residences) ? tax.residences : [])[0] as
    | { country?: string; tin?: string }
    | undefined
  const taxCard = card(
    'tax_residence',
    'u-tax',
    x.say('inv.update.rest.tax'),
    'flag',
    [
      firstTax?.country
        ? firstTax.tin
          ? x.say('inv.update.taxBlock.previous', {
              country: name(firstTax.country),
              tin: groupedTin(firstTax.country, firstTax.tin),
            })
          : name(firstTax.country)
        : '',
      tax.usPerson === true
        ? say(`inv.update.us.yes.${g}`)
        : tax.usPerson === false
          ? say(`inv.update.us.none.${g}`)
          : '',
    ]
      .filter(Boolean)
      .join(' · '),
    'f',
    back('/dossier/residence-fiscale'),
  )

  if (update.sentAt) {
    // What the update did not change, confirmed by her before she sent it.
    const kept = (
      change
        ? [identityCard, situationCard, change.kind === 'country' ? null : taxCard, bankCard]
        : [identityCard, contactCard, situationCard, taxCard, bankCard]
    ).filter((c): c is RestCard => c !== null)
    const proof = contact.proof as { type?: string; date?: string } | undefined
    return (
      <Sent
        x={x}
        g={g}
        update={update}
        file={file.blocks}
        name={name}
        adviser={adviserCard}
        advised={Boolean(adviser && firm)}
        kept={kept}
        proof={
          proof?.type && (PROOF_TYPES as readonly string[]).includes(proof.type) && proof.date
            ? x.say('inv.update.proof.of', {
                type: say(`inv.file.contact.proof.${proof.type}`),
                date: x.day(proof.date),
              })
            : null
        }
        taxAddress={
          tax.sameAddress !== false
            ? x.say('inv.update.tax.same')
            : (line(tax.taxAddress as Record<string, unknown>, name) ?? '')
        }
        taxOn={blockOf('tax_residence')?.createdAt ?? null}
      />
    )
  }

  if (change && !ownMove) {
    const selfCert = itemOf(file.requirements, 'tax_self_certification')
    const taxDone = Boolean(selfCert && !OWED.includes(selfCert.status))
    const residences = Array.isArray(tax.residences)
      ? (tax.residences as { country?: string; tin?: string }[])
      : []
    const names = residences.some((r) => r.country === change.residenceCountry)
    const before = residences.find((r) => r.country === change.previousCountry)
    const taxBlock = blockOf('tax_residence')
    const taxInitial = { ...tax }
    // « Proposé à partir de votre adresse fiscale »: the country declared, in place of the former.
    if (!names && !taxDone) {
      taxInitial.residences = [{ country: change.residenceCountry }]
      delete taxInitial.selfCertification
    }
    const previousHome = line(contact.address as Record<string, unknown> | undefined, name)
    const sameAddress = tax.sameAddress !== false
    const proofLabel =
      proof?.type && (PROOF_TYPES as readonly string[]).includes(proof.type)
        ? say(`inv.file.contact.proof.${proof.type}`)
        : null
    // A move within France (D1 v232 `MiseAJourFrance`): the tax block confirmed with the rest.
    const rest = [
      identityCard,
      situationCard,
      change.kind === 'country' ? null : taxCard,
      bankCard,
    ].filter((c): c is RestCard => c !== null)
    const piecePlace = {
      holderId: holder,
      fileId: file.id,
      category: 'proof_of_address',
      ...(proofItem && OWED.includes(proofItem.status) ? { requirementId: proofItem.id } : {}),
    }
    const texts: UpdateTexts = {
      ...common,
      head: {
        title: x.say(
          change.kind === 'country' ? 'inv.update.head.country' : 'inv.update.head.address',
        ),
        lead:
          change.kind === 'country'
            ? x.say('inv.update.lead.country', {
                date: x.day(change.declaredOn),
                country: the(change.residenceCountry),
              })
            : x.say('inv.update.lead.address', { date: x.day(change.declaredOn) }),
        ready: x.say('inv.update.head.ready'),
      },
      banner: lateBanner(
        x.say(
          change.kind === 'country' ? 'inv.update.answer.country' : 'inv.update.answer.address',
        ),
      ),
      taxOpened:
        before && change.previousCountry
          ? x.say('inv.update.taxBlock.opened', {
              previous: before.tin
                ? x.say('inv.update.taxBlock.previous', {
                    country: the(change.previousCountry),
                    tin: groupedTin(change.previousCountry, before.tin),
                  })
                : the(change.previousCountry),
            })
          : null,
    }
    return (
      <Update
        kept={keptSay}
        editFirst={editFirst}
        change={{
          kind: change.kind,
          contact: {
            done: contactDone,
            initial: contact,
            rows: {
              replaces:
                previousHome && !contactDone
                  ? x.say('inv.update.home.replaces', { address: previousHome })
                  : null,
              home: contactDone ? line(contact.address as Record<string, unknown>, name) : null,
              proof:
                contactDone && proofLabel && proof?.date
                  ? x.say('inv.update.proof.of', { type: proofLabel, date: x.day(proof.date) })
                  : (proofLabel ?? null),
              tax: {
                value: sameAddress
                  ? x.say('inv.update.tax.same')
                  : (line(tax.taxAddress as Record<string, unknown>, name) ?? ''),
                mark: taxBlock
                  ? x.say('inv.update.by.you.on', { date: x.day(taxBlock.createdAt) })
                  : x.say('inv.update.by.you'),
              },
              phone: {
                value: typeof contact.phone === 'string' ? contact.phone : '',
                mark: x.say('inv.update.by.you'),
              },
            },
            send: {
              prepare: preparePiece.bind(null, piecePlace),
              file: filePiece.bind(null, piecePlace),
            },
            read: readProof.bind(null, file.id),
            save: saveBlock.bind(null, file.id, 'contact'),
            search: searchAddress,
            countries,
            proofTypes: PROOF_TYPES.map((value) => ({
              value,
              label: say(`inv.file.contact.proof.${value}`),
            })),
            proofFields: {
              type: x.say('inv.file.contact.proof.type'),
              date: x.say('inv.file.contact.proof.date'),
              dateHelp: x.say('inv.file.contact.proof.date.help'),
              dateError: x.say('ui.date.help'),
            },
            address: {
              line1: x.say('inv.file.address.line1'),
              line2: x.say('inv.file.address.line2'),
              line2Help: x.say('inv.file.address.line2.help'),
              postalCode: x.say('inv.file.address.postal'),
              city: x.say('inv.file.address.city'),
              country: x.say('inv.file.address.country'),
              countOne: x.say('ui.combo.count.one'),
              countMany: x.say('ui.combo.count.many'),
            },
            piece: {
              drop: x.say('inv.update.proof.drop'),
              over: x.say('inv.ask.drop.over'),
              hint: x.say('inv.update.proof.hint'),
              phone: x.say('inv.update.proof.phone'),
              camera: x.say('inv.file.piece.camera'),
              received: x.say('inv.file.piece.received'),
              kept: x.say('inv.file.bank.kept'),
              failed: x.say('inv.ask.send.failed'),
              type: x.say('inv.ask.send.type'),
              size: x.say('inv.ask.send.size'),
            },
          },
          tax:
            change.kind === 'country'
              ? {
                  done: taxDone,
                  initial: taxInitial,
                  savedAt: taxBlock?.createdAt ?? null,
                  proposed: !names && !taxDone,
                  save: saveBlock.bind(null, file.id, 'tax_residence'),
                  countries,
                  // INV-106 is signed by its code, with no summary (D1 v228 `MiseAJour`).
                  texts: {
                    ...taxTexts(x, g, Boolean(adviser && firm)),
                    certText: x.say('inv.update.taxBlock.certText'),
                    tinPlaceholder: x.say('inv.update.taxBlock.tinPlaceholder'),
                  },
                }
              : null,
        }}
        identity={null}
        rest={rest}
        confirmUnchanged={null}
        side={side('change')}
        texts={texts}
        locale={x.l}
        {...actions}
      />
    )
  }

  // An update she opened to change her situation (#958, D1 suite v12 `MiseAJourSituation`): the
  // block open first, the rest of the file valid as it stands, « À jour » with « Modifier » only;
  // a piece that ends within three months joins it.
  //
  // Its review date come during it (#974, D1 suite v16 `MiseAJourOuverte`; `core` serves the
  // answer date once owed): her situation changed, the page becomes the review and keeps it
  // (`edited`), « Annuler mes changements » at its foot; unchanged, or put back, it is the file's
  // review as any (`MiseAJourRevue`).
  const editKind =
    update.edit === 'wealth_and_source_of_funds' || update.edit === 'tax_residence'
      ? update.edit
      : null
  const editChange = editKind ? changeOf(editKind) : undefined
  const edited = Boolean(editKind && update.answerBy && !late && editChange)
  // Read by someone other than the holder (`changes` not served): her update as it stands.
  const edit =
    editKind && (!known || !update.answerBy || late || editChange)
      ? taxEdit
        ? taxCard
        : situationCard
      : null
  // Still open to edit, nothing owed: the rest stays valid, each part changed on its page first.
  const settled = Boolean(edit && !edited)
  const identityChange = settled ? changeOf('identity') : undefined
  const parts = editParts(update)
  // A review with no change (D1 v228 `MiseAJourRevue`): the piece that expires, then the rest.
  const listed = (
    [
      ['contact', contactCard, 'p'],
      ['wealth_and_source_of_funds', edit && !taxEdit ? null : situationCard, 'f'],
      ['tax_residence', edit && taxEdit ? null : taxCard, 'f'],
      ['bank_details', bankCard, 'p'],
    ] as const
  ).map(([kind, c, gender]) => (edit ? changedIn(c, kind, gender) : c))
  const rest = listed.filter((c): c is RestCard => c !== null)
  // The piece is asked by the review, or once it ends; not when she opened the update to change
  // another block (`edit`), her piece still valid beyond three months.
  const review = reviewOf({
    expiresOn: idDoc?.expiresOn,
    identityDone: !identityCard || identityCard.done,
    // A new piece given since the update opened, by whoever entered it: a change, sent with her
    // code, as `core` refuses « nothing has changed » once the piece is renewed.
    identityRenewed: (blockOf('identity')?.createdAt ?? '') > update.since,
    // Her own update keeps her piece unless it ends soon, its review date come or not (#974).
    edit: edit ? update.edit : null,
    late,
    today,
  })
  const expiring = review.piece ? idDoc : null
  // The parts « Tout est exact » confirms: with no piece to drop, Identité among them; an account
  // awaiting her code apart (D1 v234 `MiseAJourCompteSaisi`).
  const shown = rest.filter((c) => !c.entered).length + (!expiring && identityCard ? 1 : 0)
  const apart = rest.some((c) => c.entered) ? ` ${x.say('inv.entered.update.apart')}` : ''
  const passport = idDoc?.type === 'passport'
  const editLead = expiring?.expiresOn
    ? x.say(passport ? 'inv.update.lead.edit.passport' : 'inv.update.lead.edit.id', {
        date: x.day(expiring.expiresOn),
      })
    : x.say('inv.update.lead.edit')
  // « Vous modifiez votre dossier. » once two parts change, which its lead names (#974).
  const many = parts.length > 1 && !expiring
  const words = (n: number) => (IN_WORDS[x.l] ?? IN_WORDS.fr)?.[n] ?? String(n)
  const texts: UpdateTexts = {
    ...common,
    head: edited
      ? {
          title: x.say('inv.update.open.review.head'),
          lead: x.say('inv.update.open.review.lead', {
            date: x.day(editChange?.savedAt ?? update.since),
          }),
          ready: x.say('inv.update.head.ready'),
        }
      : edit
        ? {
            title: x.say(
              many
                ? 'inv.update.open.head.many'
                : taxEdit
                  ? 'inv.update.head.edit.tax'
                  : 'inv.update.head.edit.situation',
            ),
            lead: many
              ? x.say('inv.update.open.lead.many', {
                  parts: parts.map((k) => say(`inv.update.open.part.${k}`)).join(', '),
                })
              : editLead,
            ready: x.say('inv.update.head.ready'),
          }
        : {
            title: expiring
              ? x.say(passport ? 'inv.update.head.review.passport' : 'inv.update.head.review.id')
              : x.say('inv.update.title'),
            lead: expiring?.expiresOn
              ? x.say(passport ? 'inv.update.lead.review.passport' : 'inv.update.lead.review.id', {
                  date: x.day(expiring.expiresOn),
                })
              : '',
            ready: x.say('inv.update.head.ready'),
          },
    // « Votre dossier doit contenir une pièce d'identité valable » is the piece's; an update she
    // opened to change a block has no answer date, but MiseAJourRetard's padlock once restricted.
    // Its review date come during her update (#974): the review's, said with that date.
    banner: edited
      ? lateBanner(
          file.nextReviewAt
            ? x.say('inv.update.open.review.answer', { date: x.day(file.nextReviewAt) })
            : x.say('inv.update.answer.review'),
        )
      : review.banner
        ? lateBanner(x.say('inv.update.answer.review'))
        : null,
    taxOpened: null,
    settled: settled
      ? { state: x.say('inv.update.edit.badge'), intro: x.say('inv.update.rest.settled') }
      : undefined,
    restIntro: edited
      ? shown === 1
        ? x.say(
            rest.some((c) => !c.entered)
              ? 'inv.update.open.review.rest.one'
              : 'inv.update.open.review.rest.one.here',
          )
        : x.say('inv.update.open.review.rest', { n: words(shown) })
      : undefined,
    review: {
      all: x.say('inv.update.review.all'),
      allBody:
        (shown === 1
          ? x.say('inv.update.review.all.body.one')
          : x.say('inv.update.review.all.body', { n: words(shown) })) + apart,
      exact: x.say('inv.update.review.exact'),
    },
    open: {
      changed: x.say('inv.update.open.changed'),
      saved: x.say('inv.update.open.saved'),
      cancel: {
        title: x.say('inv.update.open.cancel.title'),
        body: x.say('inv.update.open.cancel.body'),
        go: x.say('inv.update.open.cancel.go'),
        dialog: x.say('inv.update.open.cancel.dialog'),
        dialogBody: x.say('inv.update.open.cancel.dialog.body'),
        keep: x.say('inv.update.open.cancel.keep'),
        failed: x.say('inv.update.open.cancel.failed'),
      },
    },
  }
  const identityBox: ReactNode = expiring ? (
    <section
      className="iv-box iv-confirm inv-stack inv-gap16"
      aria-labelledby="c-id"
      id="u-identity"
    >
      <div className="iv-box__head">
        <h3 className="iv-box__title" id="c-id">
          {x.say('inv.update.rest.identity')}
        </h3>
        {identityCard?.done ? (
          <Badge tone="success">{x.say('inv.update.done')}</Badge>
        ) : (
          <Badge tone="info">{x.say('inv.update.todo')}</Badge>
        )}
      </div>
      {/* INV-41 in place (D1 v228 `MiseAJourRevue`): the new piece, then its fields to check; the
          current piece and its names until it is dropped. */}
      <IdentityStep
        inline={{
          fresh: true,
          drop: x.say('inv.update.review.idTitle'),
          hint: x.say('inv.update.review.idHint'),
          waiting: (
            <>
              <KeyValue
                items={[
                  {
                    label: x.say('inv.update.review.name'),
                    value: (
                      <>
                        {fullName}
                        <Mark icon="document" text={x.say('inv.update.review.read')} />
                      </>
                    ),
                  },
                  ...(born
                    ? [
                        {
                          label: x.say('inv.update.review.birth'),
                          value: (
                            <>
                              {born}
                              <Mark icon="document" text={x.say('inv.update.review.read')} />
                            </>
                          ),
                        },
                      ]
                    : []),
                  {
                    label: x.say('inv.update.review.piece'),
                    value: (
                      <>
                        {x.say('inv.update.review.piece.value', {
                          piece: pieceName,
                          number: idDoc?.number ?? '',
                          date: x.day(expiring.expiresOn as string),
                        })}
                        <Mark icon="calendar" text={x.say('inv.update.review.expiring')} />
                      </>
                    ),
                  },
                ]}
              />
              <p className="iv-t-footnote iv-muted inv-flat">{x.say('inv.update.review.idNote')}</p>
            </>
          ),
        }}
      />
    </section>
  ) : null
  // « Votre déclaration précédente date du …, saisie par … » (#958): the block she changes, as it
  // stood when the update opened (#974: once she has saved hers, the version it replaced).
  const editedBlock = taxEdit ? blockOf('tax_residence') : wealth
  const prior = editChange
    ? editChange.was
    : editedBlock
      ? { createdAt: editedBlock.createdAt, source: editedBlock.source }
      : null
  // « Votre déclaration du … : France, numéro fiscal …, ni citoyenne …, aucune fonction … » (#954),
  // while she has not saved hers; then who entered the one it replaced, as for the situation.
  const pepEnded =
    typeof (pep.details as { endedOn?: unknown } | undefined)?.endedOn === 'string'
      ? ((pep.details as { endedOn: string }).endedOn as string)
      : null
  const taxPrior =
    taxEdit && !editChange && editedBlock
      ? x.say('inv.update.tax.edit.prior', {
          date: x.day(editedBlock.createdAt),
          what: [
            taxCard?.meta,
            pep.isPep === true
              ? x.say(
                  pepEnded ? 'inv.update.tax.edit.pep.self.ended' : 'inv.update.tax.edit.pep.self',
                  { date: pepEnded ? x.day(pepEnded) : '' },
                )
              : pep.closeToPep === true
                ? x.say('inv.update.tax.edit.pep.close')
                : pep.isPep === false
                  ? x.say('inv.update.tax.edit.pep.none')
                  : '',
          ]
            .filter(Boolean)
            .join(', ')
            .replaceAll(' · ', ', '),
        })
      : null
  const editBox: ReactNode = edit ? (
    <section className="iv-box iv-confirm inv-stack inv-gap24" aria-labelledby="c-sit" id={edit.id}>
      <div className="iv-box__head">
        <h3 className="iv-box__title" id="c-sit">
          {edit.title}
        </h3>
        {settled ? (
          // « Modifiée » once saved, during this visit or before (#974).
          <EditBadge
            kind={editKind ?? 'wealth_and_source_of_funds'}
            changed={Boolean(editChange)}
            texts={{
              editing: x.say('inv.update.edit.badge'),
              changed: x.say('inv.update.open.changed'),
            }}
          />
        ) : (
          <Badge tone="info">{x.say('inv.update.edit.badge')}</Badge>
        )}
      </div>
      {prior && (
        <p className="iv-confirm__by inv-flat">
          <Icon name="info" />
          <span>
            {taxPrior ??
              x.say(byKey(prior.source), {
                date: x.day(prior.createdAt),
              })}
          </span>
        </p>
      )}
      {/* The review date come during it (#974, #1003 D1 suite v19): her save counts for the
          review, « Annuler mes changements » beside it puts back her former declaration. */}
      {taxEdit ? (
        <>
          <TaxEdit move={CONTACT} certified={taxCertified} />
          {edited && editChange?.was ? (
            <div>
              <DiscardChanges
                run={discardBlock.bind(null, file.id, 'tax_residence' as const)}
                texts={{
                  go: x.say('inv.update.open.discard.go'),
                  failed: x.say('inv.update.open.discard.failed'),
                }}
                locale={x.l}
              />
            </div>
          ) : null}
        </>
      ) : (
        <SituationStep
          inline
          keptSince={update.since}
          review={
            edited
              ? {
                  act: editChange?.was ? (
                    <DiscardChanges
                      run={discardBlock.bind(null, file.id, 'wealth_and_source_of_funds' as const)}
                      texts={{
                        go: x.say('inv.update.open.discard.go'),
                        failed: x.say('inv.update.open.discard.failed'),
                      }}
                      locale={x.l}
                    />
                  ) : null,
                }
              : undefined
          }
        />
      )}
    </section>
  ) : null
  // Out of review, the piece reads « pièce d'identité valable » (D1 suite v12).
  // Its review date come during her update too (#974, `MiseAJourOuverte`).
  const identityValid = identityCard && {
    ...identityCard,
    meta: x.say('inv.update.rest.id.valid', { name: fullName }),
  }
  const identityRest = settled
    ? changedIn(identityValid, 'identity', 'f')
    : edited
      ? identityValid
      : identityCard
  // Her identity changed here (#974): a block under the situation, out of the list.
  const identityChanged: ReactNode =
    identityChange && !expiring ? (
      <section
        className="iv-box iv-confirm inv-stack inv-gap16"
        aria-labelledby="c-id"
        id="u-identity"
      >
        <div className="iv-box__head">
          <h3 className="iv-box__title" id="c-id">
            {x.say('inv.update.rest.identity')}
          </h3>
          <Badge tone="info">{x.say('inv.update.open.changed')}</Badge>
        </div>
        <IdentityStep inline={{}} />
      </section>
    ) : null
  const inList = expiring || identityChanged ? [] : [identityRest]
  return (
    <Update
      editFirst={editFirst}
      change={null}
      editing={
        edit && {
          box: editBox,
          // Saved with every field it requires (#974: one emptied puts the point back).
          done:
            Boolean(editChange) &&
            (taxEdit
              ? taxCertified &&
                typeof pep.isPep === 'boolean' &&
                typeof pep.closeToPep === 'boolean'
              : situationComplete(wealth?.data ?? {})),
          title: edit.title,
          id: edit.id,
          kind: editKind ?? 'wealth_and_source_of_funds',
        }
      }
      identity={
        identityBox
          ? {
              box: identityBox,
              done: identityCard?.done ?? false,
              title: x.say('inv.update.rest.identity'),
            }
          : identityChanged
            ? { box: identityChanged, done: true, title: x.say('inv.update.rest.identity') }
            : null
      }
      rest={[...inList, ...rest]
        .filter((c): c is RestCard => c !== null)
        // Open to edit, a part changed on its page comes first (#974).
        .sort((a, b) =>
          settled ? Number(Boolean(b.changedMeta)) - Number(Boolean(a.changedMeta)) : 0,
        )}
      // « Tout est exact » sends the file as it stands only when nothing of it changed: a part she
      // changed in an update she opened is confirmed with the rest instead (#974; `core`'s gate).
      confirmUnchanged={
        review.unchanged && !(update.edit && changes.length > 0)
          ? confirmUnchanged.bind(null, file.id)
          : null
      }
      cancel={settled && update.cancellable ? cancelUpdate.bind(null, file.id) : null}
      kept={settled ? keptSay : null}
      side={side(edited ? 'edited' : edit ? 'edit' : expiring ? 'review' : 'change')}
      texts={texts}
      locale={x.l}
      {...actions}
    />
  )
}

/** Who entered the block she changes (#958): her, her adviser on her behalf, or 1vest. */
const byKey = (source: string): MessageKey =>
  source === 'holder'
    ? 'inv.update.edit.by.holder'
    : source === 'adviser_on_behalf'
      ? 'inv.update.edit.by.adviser'
      : 'inv.update.edit.by.staff'

/**
 * #345 (D1 v234 `MiseAJourCompteSaisi`): the bank card while an account 1vest entered awaits her
 * code: « Nouveau compte (fictif) …, saisi par 1vest le … d'après le RIB reçu par courrier. Il
 * remplace le compte se terminant par 0233. », and « Confirmer avec un code » towards INV-101.
 */
function enteredCard(rest: RestCard | null, block: Block | undefined, x: Texts): RestCard | null {
  if (!rest || !block?.awaitsCode) return rest
  const meta = enteredMeta(block, x)
  return {
    ...rest,
    meta,
    edit: null,
    entered: {
      badge: x.say('inv.entered.badge'),
      action: x.say('inv.entered.action'),
      href: ENTERED_CODE,
    },
  }
}

/** D1 v228 `MiseAJourEnvoyee`: the update sent with her code, in review by our teams. */
function Sent({
  x,
  g,
  update,
  file,
  name,
  adviser,
  advised,
  kept,
  proof,
  taxAddress,
  taxOn,
}: {
  x: Texts
  g: 'f' | 'm'
  update: FileUpdate
  file: Block[]
  name: (iso: string) => string
  adviser: ReactNode
  advised: boolean
  /** « Le reste de votre dossier », confirmed, or given anew, by her before she sent it. */
  kept: RestCard[]
  /** « Facture d'électricité du 20/11/2026 », the proof saved with the address. */
  proof: string | null
  /** « La même », or the tax address. */
  taxAddress: string
  /** When she gave it: « Saisi par vous, le 25/11/2026 ». */
  taxOn: string | null
}) {
  const say = (key: string, vars?: Record<string, string>) => x.say(key as MessageKey, vars)
  const sentOn = x.day(update.sentAt as string)
  const kind = update.change?.kind
  const contact = dataOf(file, 'contact')
  const tax = dataOf(file, 'tax_residence')
  const first = (Array.isArray(tax.residences) ? tax.residences : [])[0] as
    | { country?: string; tin?: string }
    | undefined
  const informed = say(`inv.update.sent.informed.${g}`)
  const steps: TimelineStep[] = [
    {
      label: x.say('inv.update.next.you.done'),
      state: 'done',
      meta: x.say('inv.update.next.on', { date: sentOn }),
    },
    {
      label: x.say('inv.update.next.team'),
      state: 'current',
      meta: kind ? say(`inv.update.next.team.sent.${kind}`) : x.say('inv.update.next.team.meta'),
      extra: <OwnerBadge owner="other" label={x.say('inv.subs.owner.team')} locale={x.l} />,
    },
    {
      label: x.say('inv.update.next.done'),
      state: 'todo',
      meta: say(
        advised ? `inv.update.next.done.meta.${g}` : `inv.update.next.done.meta.direct.${g}`,
      ),
    },
  ]
  const by = x.say('inv.update.by.you')
  return (
    <div className="inv-stack inv-gap24">
      <div className="iv-illuhead">
        <IllustrationSlot size="md" state="resolved" />
        <h2>{x.say('inv.update.sent.title')}</h2>
        <p>
          {kind
            ? say(`inv.update.sent.lead.${kind}${advised ? '' : '.direct'}`, { informed })
            : x.say('inv.update.sent.lead.plain', { informed })}
        </p>
      </div>
      <StatusBanner tone="success" title={x.say('inv.update.sent.nothing')} wide locale={x.l}>
        {x.say('inv.update.sent.nothing.body', { date: sentOn })}
      </StatusBanner>
      <div className="iv-pagecols" style={{ ['--pagecols-side' as string]: '300px' }}>
        <div className="iv-pagecols__main">
          <div className="inv-stack inv-gap16">
            {kind && (
              <section className="iv-box iv-confirm" aria-labelledby="c-coord">
                <div className="iv-box__head">
                  <h3 className="iv-box__title" id="c-coord">
                    {x.say('inv.update.contact')}
                  </h3>
                  <Badge>{x.say('inv.update.inReview')}</Badge>
                </div>
                <KeyValue
                  items={[
                    {
                      label: x.say('inv.update.home'),
                      value: (
                        <>
                          {line(contact.address as Record<string, unknown> | undefined, name)}
                          <Mark icon="document" text={x.say('inv.update.home.read')} />
                        </>
                      ),
                    },
                    ...(proof
                      ? [
                          {
                            label: x.say('inv.update.proof'),
                            value: (
                              <>
                                {proof}
                                <Mark icon="upload" text={x.say('inv.update.proof.by')} />
                              </>
                            ),
                          },
                        ]
                      : []),
                    {
                      label: x.say('inv.update.tax'),
                      value: (
                        <>
                          {taxAddress}
                          <Mark
                            icon="edit"
                            text={
                              taxOn ? x.say('inv.update.by.you.on', { date: x.day(taxOn) }) : by
                            }
                          />
                        </>
                      ),
                    },
                    {
                      label: x.say('inv.update.phone'),
                      value: (
                        <>
                          {typeof contact.phone === 'string' ? contact.phone : ''}
                          <Mark icon="edit" text={by} />
                        </>
                      ),
                    },
                  ]}
                />
                <div className="iv-box__foot">
                  <p className="iv-confirm__done">
                    <Icon name="check-circle" />
                    {x.say('inv.update.sent.on', { date: sentOn })}
                  </p>
                </div>
              </section>
            )}
            {kind === 'country' && (
              <section className="iv-box iv-confirm" aria-labelledby="c-fisc">
                <div className="iv-box__head">
                  <h3 className="iv-box__title" id="c-fisc">
                    {x.say('inv.update.taxBlock')}
                  </h3>
                  <Badge>{x.say('inv.update.inReview')}</Badge>
                </div>
                <KeyValue
                  items={[
                    {
                      label: x.say('inv.update.taxBlock.country'),
                      value: (
                        <>
                          {first?.country ? name(first.country) : ''}
                          <Mark icon="edit" text={by} />
                        </>
                      ),
                    },
                    ...(first?.tin
                      ? [
                          {
                            label: x.say('inv.update.taxBlock.tin'),
                            value: (
                              <>
                                {groupedTin(first.country, first.tin)}
                                <Mark icon="edit" text={by} />
                              </>
                            ),
                          },
                        ]
                      : []),
                    {
                      label: say(`inv.update.taxBlock.us.${g}`),
                      value: (
                        <>
                          {tax.usPerson === true ? x.say('inv.yes') : x.say('inv.no')}
                          <Mark icon="edit" text={by} />
                        </>
                      ),
                    },
                  ]}
                />
                <div className="iv-box__foot">
                  <p className="iv-confirm__done">
                    <Icon name="check-circle" />
                    {x.say('inv.update.taxBlock.signed', { date: sentOn })}
                  </p>
                </div>
              </section>
            )}
            {kept.length > 0 && (
              <section className="inv-stack inv-gap12" aria-labelledby="h-reste">
                <h2 className="iv-t-headline" id="h-reste">
                  {x.say('inv.update.rest')}
                </h2>
                <List>
                  {kept.map((card) => (
                    <ListItem
                      key={card.id}
                      icon={card.icon}
                      title={
                        <>
                          {card.title}
                          {/* Given anew by her: in review with the rest (MiseAJourEnvoyee). An
                              account 1vest entered still awaits her code (D1 v234). */}
                          {card.entered ? (
                            <Badge tone="warning">{card.entered.badge}</Badge>
                          ) : card.changed ? (
                            <Badge>{x.say('inv.update.inReview')}</Badge>
                          ) : (
                            <Badge tone="success">{x.say('inv.update.done')}</Badge>
                          )}
                        </>
                      }
                      meta={card.changed || card.entered ? card.meta : card.doneText}
                      trail={
                        card.entered && (
                          <ButtonLink
                            variant="secondary"
                            size="sm"
                            icon="lock"
                            href={card.entered.href}
                          >
                            {card.entered.action}
                          </ButtonLink>
                        )
                      }
                    />
                  ))}
                </List>
              </section>
            )}
            <div>
              <ButtonLink href="/" variant="secondary" as={NextLink}>
                {x.say('inv.update.sent.home')}
              </ButtonLink>
            </div>
          </div>
        </div>
        <aside className="iv-pagecols__side">
          <div className="inv-stack inv-gap16">
            <StatusTimeline title={x.say('inv.update.next')} steps={steps} locale={x.l} />
            {adviser}
          </div>
        </aside>
      </div>
    </div>
  )
}
