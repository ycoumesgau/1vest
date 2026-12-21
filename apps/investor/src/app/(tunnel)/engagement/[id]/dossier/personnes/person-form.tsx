'use client'

import type { Locale } from '@1vest/i18n'
import { type Commune, loadCommunes } from '@1vest/places'
import {
  BirthPlace,
  type BirthPlaceValue,
  Button,
  Check,
  Combobox,
  type ComboEntry,
  KeyValue,
  Mark,
  Note,
  RadioCard,
  RadioCards,
  StatusBanner,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { DayField } from '@/components/file/day-field'
import type { Reading } from '@/components/file/reading'
import { Proposed } from '@/components/file/reading'
import type { Done } from '@/lib/done'
import type { NewField, PepFunction, PepRelative, PersonCardInput } from '@/lib/entity-people'
import type { CardView } from '@/lib/entity-people-view'
import { addPerson, savePersonCard } from './actions'
import { type PersonReportTexts, ReportDialog } from './report-dialog'

export type PersonFormTexts = Record<
  | 'roles'
  | 'rolesHelp'
  | 'legalRep'
  | 'legalRepDesc'
  | 'legalRepRegister'
  | 'signatory'
  | 'signatoryDesc'
  | 'ubo'
  | 'uboDesc'
  | 'uboGraph'
  | 'contact'
  | 'contactDesc'
  | 'identity'
  | 'civility'
  | 'name'
  | 'birthDate'
  | 'birthPlace'
  | 'nationality'
  | 'piece'
  | 'identityRead'
  | 'pieceLabel'
  | 'residence'
  | 'address'
  | 'postalCode'
  | 'city'
  | 'country'
  | 'residenceHelp'
  | 'function'
  | 'functionLabel'
  | 'functionExample'
  | 'functionHelp'
  | 'functionRegister'
  | 'pep'
  | 'pepSelf'
  | 'pepClose'
  | 'yes'
  | 'no'
  | 'pepHelp'
  | 'pepOwn'
  | 'pepFn'
  | 'pepFnExample'
  | 'pepCountry'
  | 'pepStart'
  | 'pepEnd'
  | 'pepEndHelp'
  | 'pepOngoing'
  | 'relative'
  | 'relativeName'
  | 'relativeLink'
  | 'relativeAdd'
  | 'pepLock'
  | 'holding'
  | 'holdingLabel'
  | 'errBirthDate'
  | 'errBirthPlace'
  | 'errNationality'
  | 'errAddress'
  | 'errPostalCode'
  | 'errCity'
  | 'errCountry'
  | 'errAnswer'
  | 'errFn'
  | 'errCityNew'
  | 'errFnNew'
  | 'errPepCountry'
  | 'errStart'
  | 'errEnd'
  | 'errRelativeName'
  | 'errRelativeLink'
  | 'dateError'
  | 'dayHint'
  | 'cancel'
  | 'saveCard'
  | 'saveChanges'
  | 'failed'
  | 'pieceFirst'
  | 'pieceFirstHelp'
  | 'lastName'
  | 'firstNames'
  | 'civilityM'
  | 'civilityMme'
  | 'nationalityAdd'
  | 'errRoles'
  | 'errLastName'
  | 'errFirstNames'
  | 'errCivility'
  | 'errBirthDateNew'
  | 'errBirthWrong'
  | 'errBirthFuture'
  | 'errCommune'
  | 'errBirthCity'
  | 'errNationalityNew'
  | 'errAnswerNew',
  string
> & {
  /** « Signaler une erreur » on the identity group (10 c, #1095). */
  report: PersonReportTexts
}

/**
 * « Ajouter une personne » ((suite) v31 point 9 a and b): the form of a card not saved yet. Its
 * piece comes first, in the same gesture: read, it proposes the name and the birth on their fields
 * (« Lu sur le document », « Accepter »); « Enregistrer la fiche » accepts what is still proposed.
 */
export type CreateMode = {
  reading: Reading<NewField>
  /** « Lu sur le document ». */
  source: string
  /** « Tout accepter », under the identity while a value read is still proposed. */
  acceptAll: string
  /** The fields the form shows the reading of. */
  shown: readonly NewField[]
  /** The drop zone of « D'abord, sa pièce d'identité ». */
  piece: React.ReactNode
  /** The piece filed and still held, given to the person when the card is saved. */
  documentId: string | null
  /** Its other face, when one was dropped. */
  backDocumentId: string | null
  /** Saved: the card closes, its toast says whose. */
  onCreated: (name: string) => void
  /** The name and roles as typed, for the card's head (9 b: « Jordan Ferrandi », its roles). */
  onDraft?: (draft: {
    name: string
    roles: { representative: boolean; signatory: boolean; owner: boolean; contact: boolean }
    /** Something typed or chosen: « Annuler » asks « Abandonner cette fiche ? » (v34 state 1). */
    typed: boolean
  }) => void
}

/** What a field's reading shows: « 04/11/1984 ». */
const dayShown = (v: string) => v.split('-').reverse().join('/')

type Fn = {
  function: string
  country: string | null
  startsOn?: string
  endsOn?: string
  ongoing: boolean
}
type Relative = Fn & { name: string; link: string | null }

const fnOf = (f: PepFunction | null | undefined): Fn => ({
  function: f?.function ?? '',
  country: f?.country ?? null,
  startsOn: f?.startsOn ?? undefined,
  endsOn: f?.endsOn ?? undefined,
  // « Toujours en fonction » is ticked by default (point 12 a), and stays so while no end is given.
  ongoing: !f?.endsOn,
})
const relativeOf = (r: PepRelative): Relative => ({
  ...fnOf(r),
  name: r.name ?? '',
  link: r.link,
})
const blankRelative = (): Relative => ({ ...fnOf(null), name: '', link: null })
/** A « Ce proche » box nothing was typed in. */
const blank = (r: Relative) =>
  !r.name.trim() && !r.link && !r.function.trim() && !r.country && !r.startsOn && !r.endsOn

/**
 * What `core` refused that the form can say under its field: a date it holds impossible (a birth
 * or a start to come, an end before the start). Anything else is said as a failure.
 */
function refusedOf(
  fields: Record<string, string> | undefined,
  dateError: string,
  birthError = dateError,
) {
  const told: Record<string, string> = {}
  for (const key of Object.keys(fields ?? {})) {
    if (key === 'birthDate') told.birthDate = birthError
    const day = /^publicFunction\.(own|relatives\.\d+)\.(startsOn|endsOn)$/.exec(key)
    if (day) told[`${day[1]}.${day[2]}`] = dateError
  }
  return Object.keys(told).length > 0 &&
    Object.keys(told).length === Object.keys(fields ?? {}).length
    ? told
    : null
}

/** The function's details as `core` takes them, an end dropped while still held. */
const sentFn = (f: Fn): PepFunction => ({
  function: f.function.trim() || null,
  country: f.country,
  startsOn: f.startsOn ?? null,
  endsOn: f.ongoing ? null : (f.endsOn ?? null),
})

/** The communes, loaded once the form opens (about a megabyte, `@1vest/places`). */
function useCommunes() {
  const [list, setList] = useState<readonly Commune[]>([])
  useEffect(() => {
    let live = true
    // Not loaded, the list stays empty: the commune is still asked, its country can be chosen.
    void loadCommunes()
      .then((communes) => {
        if (live) setList(communes)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])
  return list
}

/**
 * A card's form, « Modifier » or « Compléter la fiche » ((suite) v31 `PersonnesFiche` 10 a and
 * 10 b, `PersonnesEtatsOuverts` 12), in the card itself. What a piece or the register gave is read
 * only, with its source (D1 decision); what the team types is its own: the birth where nothing
 * gave it, the residence, the function, the role « Contact », « Fonction publique importante » and
 * its details. Saved even incomplete: what is missing is said under its field, and counted on the
 * card.
 */
export function PersonForm({
  id,
  card,
  piece,
  pieceHeld,
  countries,
  nationalities,
  links,
  texts,
  locale,
  onCancel,
  onSaved,
  create,
}: {
  id: string
  card: CardView
  /** The piece's zone, while the card still owes it (10 b): read, it gives the birth. */
  piece: React.ReactNode
  /** A piece is given and being read: the birth comes from it, not typed. */
  pieceHeld: boolean
  countries: readonly ComboEntry[]
  nationalities: readonly ComboEntry[]
  /** « Son lien avec … », `RELATIVE_LINKS` in words. */
  links: readonly ComboEntry[]
  texts: PersonFormTexts
  locale: Locale
  onCancel: () => void
  /** Saved whole: the card closes in place, its toast said. */
  onSaved: () => void
  /** A new card (« Ajouter une personne »): its roles, name and piece are given here. */
  create?: CreateMode
}) {
  const form = card.form
  const communes = useCommunes()
  const router = useRouter()
  const [reporting, setReporting] = useState(false)
  const civilities: readonly ComboEntry[] = [
    { value: 'M.', label: texts.civilityM },
    { value: 'Mme', label: texts.civilityMme },
  ]
  const [contact, setContact] = useState(form.roles.contact)
  /** Each « Enregistrer » says again what a date's text has wrong (`DayField`). */
  const [saves, setSaves] = useState(0)
  // A card the team adds, or added, has its roles and name its own (point 9).
  const rolesOpen = Boolean(create) || form.added
  const [roles, setRoles] = useState({
    representative: form.roles.representative,
    signatory: form.roles.signatory,
    owner: form.roles.owner,
  })
  const namesOpen = Boolean(create) || form.names !== null
  const [names, setNames] = useState({
    civility: form.names?.civility ?? null,
    lastName: form.names?.lastName ?? '',
    firstNames: form.names?.firstNames ?? '',
  })
  const reading = create?.reading
  const onDraft = create?.onDraft
  const [touched, setTouched] = useState(false)
  useEffect(() => {
    onDraft?.({
      name: `${names.firstNames.trim()} ${names.lastName.trim()}`.trim(),
      roles: { ...roles, contact },
      typed:
        touched ||
        Boolean(names.civility || names.lastName.trim() || names.firstNames.trim()) ||
        roles.representative ||
        roles.signatory ||
        roles.owner ||
        contact,
    })
  }, [onDraft, names, roles, contact, touched])
  const [birthDate, setBirthDate] = useState(form.birth.birthDate ?? undefined)
  const [birth, setBirth] = useState<BirthPlaceValue>(() => ({
    // A new card opens on « France », as drawn (9 a); the piece read may say another country.
    country: form.birth.birthCountry ?? (create ? 'FR' : null),
    commune: null,
    department: null,
    city: form.birth.birthCountry === 'FR' ? '' : (form.birth.birthPlace ?? ''),
  }))
  const [nats, setNats] = useState<(string | null)[]>(() =>
    form.birth.nationalities.length > 0 ? [...form.birth.nationalities] : [null],
  )
  const nationality = nats[0] ?? null
  const setNationality = (value: string | null) => setNats((list) => [value, ...list.slice(1)])
  // The birth place as a piece wrote it (« Bastia (2B) »), until a commune of the list is chosen.
  const [readPlace, setReadPlace] = useState<string | null>(null)
  const [address, setAddress] = useState<{
    line1: string
    postalCode: string
    city: string
    country: string | null
  }>({
    line1: form.address?.line1 ?? '',
    postalCode: form.address?.postalCode ?? '',
    city: form.address?.city ?? '',
    // No residence held: « France » first, as the design opens it (10 b).
    country: form.address?.country ?? 'FR',
  })
  const [entityFunction, setEntityFunction] = useState(form.entityFunction ?? '')
  const pf = form.publicFunction
  const [isPep, setIsPep] = useState<boolean | null>(pf ? pf.isPep : null)
  const [closeToPep, setCloseToPep] = useState<boolean | null>(pf ? pf.closeToPep : null)
  const [own, setOwn] = useState<Fn>(() => fnOf(pf?.own))
  const [relatives, setRelatives] = useState<Relative[]>(() =>
    pf?.relatives?.length ? pf.relatives.map(relativeOf) : [blankRelative()],
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const [saving, startSave] = useTransition()
  const root = useRef<HTMLDivElement>(null)
  const [tries, setTries] = useState(0)
  // After a save with something missing, the first field said is focused.
  useEffect(() => {
    if (tries === 0) return
    root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [tries])

  // What the new card's piece proposes goes on its empty fields; a value typed stays (9 b).
  const readKey = reading
    ? (
        [
          'civility',
          'lastName',
          'firstNames',
          'birthDate',
          'birthPlace',
          'birthCountry',
          'nationality',
        ] as const
      )
        .map((k) => reading.readOf(k) ?? '')
        .join('|')
    : ''
  // biome-ignore lint/correctness/useExhaustiveDependencies: on each new reading only
  useEffect(() => {
    if (!reading || !readKey.replaceAll('|', '')) return
    const v = (k: NewField) => reading.readOf(k)
    setNames((n) => ({
      civility: n.civility ?? v('civility') ?? null,
      lastName: n.lastName || v('lastName') || '',
      firstNames: n.firstNames || v('firstNames') || '',
    }))
    if (!birthDate && v('birthDate')) setBirthDate(v('birthDate'))
    if (!nationality && v('nationality')) setNationality(v('nationality') ?? null)
    const place = v('birthPlace')
    const country = v('birthCountry') ?? (place ? 'FR' : undefined)
    // Nothing typed of the place yet (« France » as opened counts as nothing typed).
    const untyped = !birth.commune && !birth.city && (!birth.country || Boolean(create))
    if (country && untyped) {
      const commune =
        country === 'FR' ? communes.find((c) => `${c.name} (${c.department.code})` === place) : null
      setBirth({
        country,
        commune: commune?.code ?? null,
        department: commune?.department.code ?? null,
        city: country === 'FR' ? '' : (place ?? ''),
      })
      if (country === 'FR' && !commune) setReadPlace(place ?? null)
    }
  }, [readKey])

  /** A field of the new card wrapped as the reading proposes it (« Lu sur le document »). */
  const proposed = (
    k: NewField,
    filled: boolean,
    field: React.ReactNode,
    shown?: (v: string) => string,
  ) =>
    reading && create && (reading.read || reading.status === 'unread') ? (
      <Proposed
        field={k}
        reading={reading}
        shown={shown}
        filled={filled}
        source={create.source}
        onAccept={() => reading.accept(k)}
        onUndo={() => reading.undo(k)}
        locale={locale}
      >
        {field}
      </Proposed>
    ) : (
      field
    )
  const typed = (k: NewField) => reading?.typed(k)

  const f = (k: string) => `inv-ep-${card.id}-f-${k}`
  const birthTyped = Boolean(create) || (!form.locked && !pieceHeld)
  // The place as written before the list loaded keeps its words until a commune is chosen.
  const placeOf = () => {
    if (birth.country !== 'FR') return birth.city.trim() || null
    const commune = communes.find((c) => c.code === birth.commune)
    return commune
      ? `${commune.name} (${commune.department.code})`
      : birth.commune === null && readPlace
        ? readPlace
        : birth.commune === null && form.birth.birthCountry === 'FR'
          ? form.birth.birthPlace
          : null
  }

  // A message goes as soon as its field is filled (v38): each field's value, by its error's key.
  const fnNow = (at: string, x: Fn) => ({
    [`${at}.function`]: x.function.trim(),
    [`${at}.country`]: x.country ?? '',
    [`${at}.startsOn`]: x.startsOn ?? '',
    [`${at}.endsOn`]: x.ongoing ? 'ongoing' : (x.endsOn ?? ''),
  })
  const now: Record<string, string> = {
    roles: roles.representative || roles.signatory || roles.owner || contact ? 'yes' : '',
    civility: names.civility ?? '',
    lastName: names.lastName.trim(),
    firstNames: names.firstNames.trim(),
    birthDate: birthDate ?? '',
    birthPlace: placeOf() ?? '',
    nationality: nationality ?? '',
    line1: address.line1.trim(),
    postalCode: address.postalCode.trim(),
    city: address.city.trim(),
    addressCountry: address.country ?? '',
    entityFunction: entityFunction.trim(),
    isPep: isPep === null ? '' : String(isPep),
    closeToPep: closeToPep === null ? '' : String(closeToPep),
    ...fnNow('own', own),
    ...Object.assign(
      {},
      ...relatives.map((r, i) => ({
        [`relatives.${i}.name`]: r.name.trim(),
        [`relatives.${i}.link`]: r.link ?? '',
        ...fnNow(`relatives.${i}`, r),
      })),
    ),
  }
  const before = useRef(now)
  const nowKey = JSON.stringify(now)
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a change of a value only
  useEffect(() => {
    const was = before.current
    before.current = now
    const filled = Object.keys(now).filter((k) => now[k] && now[k] !== was[k])
    if (filled.length === 0) return
    setErrors((e) =>
      filled.some((k) => k in e)
        ? Object.fromEntries(Object.entries(e).filter(([k]) => !filled.includes(k)))
        : e,
    )
  }, [nowKey])

  const save = () => {
    setSaves((n) => n + 1)
    const wrong: Record<string, string> = {}
    const input: PersonCardInput = { contact }
    if (rolesOpen) {
      if (!roles.representative && !roles.signatory && !roles.owner && !contact)
        wrong.roles = texts.errRoles
      if (
        !create &&
        (roles.representative !== form.roles.representative ||
          roles.signatory !== form.roles.signatory ||
          roles.owner !== form.roles.owner)
      )
        input.roles = roles
    }
    // No role left: said under the roles, nothing of them sent.
    if (wrong.roles) delete input.roles
    if (namesOpen) {
      const lastName = names.lastName.trim()
      const firstNames = names.firstNames.trim()
      // A new card says each field it lacks (v38); a card held keeps its civility optional.
      if (create && !names.civility) wrong.civility = texts.errCivility
      if (!lastName) wrong.lastName = texts.errLastName
      if (!firstNames) wrong.firstNames = texts.errFirstNames
      if (
        !create &&
        (names.civility !== form.names?.civility ||
          lastName !== form.names?.lastName ||
          firstNames !== form.names?.firstNames)
      ) {
        input.civility = names.civility
        if (lastName) input.lastName = lastName
        if (firstNames) input.firstNames = firstNames
      }
    }
    if (birthTyped) {
      const place = placeOf()
      if (!birthDate) wrong.birthDate = create ? texts.errBirthDateNew : texts.errBirthDate
      // A day to come is said before core refuses it (v38 8 b).
      else if (create && birthDate > new Date().toISOString().slice(0, 10))
        wrong.birthDate = texts.errBirthFuture
      if (!place || !birth.country)
        wrong.birthPlace = !create
          ? texts.errBirthPlace
          : birth.country === 'FR'
            ? texts.errCommune
            : birth.country
              ? texts.errBirthCity
              : texts.errBirthPlace
      if (!nationality) wrong.nationality = create ? texts.errNationalityNew : texts.errNationality
      const typed = Boolean(birthDate || place || birth.country || nationality)
      if (typed || card.form.birth.birthDate || card.form.birth.birthPlace) {
        input.birthDate = birthDate ?? null
        input.birthPlace = place
        input.birthCountry = birth.country
        // In the order typed, each once (« Ajouter une nationalité »).
        input.nationalities = [...new Set(nats.filter((n): n is string => Boolean(n)))]
      }
    }
    if (!form.addressLocked) {
      const parts = [address.line1.trim(), address.postalCode.trim(), address.city.trim()]
      // A residence held is changed, not emptied: emptied, its parts are said missing.
      const any = parts.some(Boolean) || Boolean(form.address)
      if (any || roles.owner) {
        if (!parts[0]) wrong.line1 = texts.errAddress
        if (!parts[1]) wrong.postalCode = texts.errPostalCode
        if (!parts[2]) wrong.city = create ? texts.errCityNew : texts.errCity
        if (!address.country) wrong.addressCountry = texts.errCountry
      }
      if (parts.every(Boolean) && address.country)
        input.address = {
          line1: parts[0] as string,
          postalCode: parts[1] as string,
          city: parts[2] as string,
          country: address.country,
        }
    }
    if ((form.functionShown || rolesOpen) && !form.office) {
      const typedFn = entityFunction.trim() || null
      if (typedFn || !create) input.entityFunction = typedFn
      // Owed by a representative or a signatory only (PRD INV-64).
      if (!typedFn && (roles.representative || roles.signatory))
        wrong.entityFunction = create ? texts.errFnNew : texts.errFn
    }
    const unanswered = create ? texts.errAnswerNew : texts.errAnswer
    if (isPep === null) wrong.isPep = unanswered
    if (closeToPep === null) wrong.closeToPep = unanswered
    const fnErrors = (at: string, x: Fn) => {
      if (!x.function.trim()) wrong[`${at}.function`] = texts.errFn
      if (!x.country) wrong[`${at}.country`] = texts.errPepCountry
      if (!x.startsOn) wrong[`${at}.startsOn`] = texts.errStart
      if (!x.ongoing && !x.endsOn) wrong[`${at}.endsOn`] = texts.errEnd
    }
    if (isPep) fnErrors('own', own)
    // An extra « Ce proche » left empty is dropped, not owed: a box cannot be removed otherwise.
    const kept = relatives.filter((r, i) => i === 0 || !blank(r))
    if (kept.length !== relatives.length) setRelatives(kept)
    if (closeToPep)
      kept.forEach((r, i) => {
        if (!r.name.trim()) wrong[`relatives.${i}.name`] = texts.errRelativeName
        if (!r.link) wrong[`relatives.${i}.link`] = texts.errRelativeLink
        fnErrors(`relatives.${i}`, r)
      })
    if (isPep !== null && closeToPep !== null)
      input.publicFunction = {
        isPep,
        closeToPep,
        own: isPep ? sentFn(own) : null,
        relatives: closeToPep
          ? kept.map((r) => ({ ...sentFn(r), name: r.name.trim() || null, link: r.link }))
          : [],
      }
    if (create) {
      // A new card is saved whole: every field it lacks is said under it at once (v38 8 a, 8 b).
      if (Object.keys(wrong).length > 0) {
        setErrors(wrong)
        return setTries((n) => n + 1)
      }
      const r = create.reading
      // « Enregistrer la fiche » accepts what is still proposed (9 b): the piece's own fields go
      // with it, as read.
      // What stays as read (accepted, or still proposed) is the piece's; typed over, the team's.
      const asRead = (['birthDate', 'birthPlace', 'nationality'] as const).filter((k) => {
        const fate = r.fateOf(k)
        return fate === 'accepted' || fate === 'proposed'
      })
      const piece = create.documentId
        ? {
            documentId: create.documentId,
            ...(create.backDocumentId ? { backDocumentId: create.backDocumentId } : {}),
            ...Object.fromEntries(
              (['type', 'number', 'expiresOn'] as const).flatMap((k) =>
                r.readOf(k) ? [[k, r.readOf(k) as string]] : [],
              ),
            ),
            read: asRead,
          }
        : undefined
      const name = `${names.firstNames.trim()} ${names.lastName.trim()}`
      return startSave(async () => {
        setFailed(false)
        const result = await addPerson(id, {
          ...input,
          roles: { ...roles, contact },
          civility: names.civility,
          lastName: names.lastName.trim(),
          firstNames: names.firstNames.trim(),
          ...(piece ? { piece } : {}),
        }).catch((): Done => ({ ok: false, status: 500 }))
        if (!result.ok) {
          const told = refusedOf(result.fields, texts.dateError, texts.errBirthWrong)
          if (!told) return setFailed(true)
          setErrors({ ...wrong, ...told })
          return setTries((n) => n + 1)
        }
        create.onCreated(name)
      })
    }
    startSave(async () => {
      setFailed(false)
      const result = await savePersonCard(id, card.id, input).catch(
        (): Done => ({ ok: false, status: 500 }),
      )
      if (!result.ok) {
        // The card moved meanwhile (sent, accepted, or read on a piece): the page shows it as it is.
        const stale = Object.values(result.fields ?? {}).includes('read_only')
        if (result.status === 409 || stale) return onCancel()
        const told = refusedOf(result.fields, texts.dateError)
        if (!told) return setFailed(true)
        setErrors({ ...wrong, ...told })
        return setTries((n) => n + 1)
      }
      setErrors(wrong)
      setTries((n) => n + 1)
      // Saved incomplete, the form stays with what is missing under each field (10 b, 12 c).
      if (Object.keys(wrong).length === 0) onSaved()
    })
  }

  const fnFields = (at: string, x: Fn, set: (next: Fn) => void) => (
    <>
      <TextField
        id={f(`${at}-fn`)}
        label={texts.pepFn}
        help={texts.pepFnExample}
        error={errors[`${at}.function`]}
        value={x.function}
        maxLength={200}
        onChange={(event) => set({ ...x, function: event.currentTarget.value })}
        locale={locale}
      />
      <Combobox
        id={f(`${at}-country`)}
        label={texts.pepCountry}
        entries={countries}
        first={['FR']}
        error={errors[`${at}.country`]}
        value={x.country}
        onChange={(value) => set({ ...x, country: value })}
        locale={locale}
      />
      <DayField
        id={f(`${at}-start`)}
        label={texts.pepStart}
        help={texts.dayHint}
        value={x.startsOn}
        onDay={(d) => set({ ...x, startsOn: d })}
        missing={errors[`${at}.startsOn`]}
        error={texts.dateError}
        locale={locale}
      />
      <DayField
        id={f(`${at}-end`)}
        label={texts.pepEnd}
        help={texts.pepEndHelp}
        value={x.endsOn}
        disabled={x.ongoing}
        onDay={(d) => set({ ...x, endsOn: d })}
        missing={errors[`${at}.endsOn`]}
        error={texts.dateError}
        locale={locale}
      />
      <span aria-hidden="true" />
      <Check
        label={texts.pepOngoing}
        checked={x.ongoing}
        onChange={(event) => set({ ...x, ongoing: event.currentTarget.checked })}
      />
    </>
  )

  const yesNo = (
    name: string,
    legend: string,
    value: boolean | null,
    set: (v: boolean) => void,
    error: string | undefined,
  ) => (
    <RadioCards legend={legend} row error={error}>
      <RadioCard
        name={f(name)}
        label={texts.yes}
        checked={value === true}
        onChange={() => set(true)}
      />
      <RadioCard
        name={f(name)}
        label={texts.no}
        checked={value === false}
        onChange={() => set(false)}
      />
    </RadioCards>
  )

  return (
    <div
      ref={root}
      className="inv-stack inv-gap24"
      aria-busy={saving || undefined}
      // Whatever is typed or chosen in a new card counts for « Abandonner cette fiche ? ».
      onInputCapture={create && !touched ? () => setTouched(true) : undefined}
      onChangeCapture={create && !touched ? () => setTouched(true) : undefined}
    >
      {failed && (
        <StatusBanner tone="error" locale={locale}>
          {texts.failed}
        </StatusBanner>
      )}
      <fieldset className="inv-ep-group">
        <legend className="iv-t-headline">{texts.roles}</legend>
        <div className="inv-stack inv-gap8">
          {rolesOpen ? (
            <>
              <Check
                id={f('role-rep')}
                aria-invalid={errors.roles ? true : undefined}
                aria-describedby={errors.roles ? f('roles-error') : undefined}
                label={texts.legalRep}
                description={texts.legalRepDesc}
                checked={roles.representative}
                onChange={(event) =>
                  setRoles({ ...roles, representative: event.currentTarget.checked })
                }
              />
              <Check
                label={texts.signatory}
                description={texts.signatoryDesc}
                checked={roles.signatory}
                onChange={(event) => setRoles({ ...roles, signatory: event.currentTarget.checked })}
              />
              <Check
                label={texts.ubo}
                description={texts.uboDesc}
                checked={roles.owner}
                onChange={(event) => setRoles({ ...roles, owner: event.currentTarget.checked })}
              />
            </>
          ) : (
            <>
              <Check
                label={texts.legalRep}
                description={
                  form.roles.representative ? texts.legalRepRegister : texts.legalRepDesc
                }
                checked={form.roles.representative}
                disabled
              />
              <Check
                label={texts.signatory}
                description={texts.signatoryDesc}
                checked={form.roles.signatory}
                disabled
              />
              <Check
                label={texts.ubo}
                description={form.roles.owner ? texts.uboGraph : texts.uboDesc}
                checked={form.roles.owner}
                disabled
              />
            </>
          )}
          <Check
            label={texts.contact}
            description={texts.contactDesc}
            checked={contact}
            onChange={(event) => setContact(event.currentTarget.checked)}
          />
        </div>
        {errors.roles ? (
          <p className="iv-field__error inv-flat" id={f('roles-error')}>
            {errors.roles}
          </p>
        ) : (
          <p className="iv-field__help inv-flat">{texts.rolesHelp}</p>
        )}
      </fieldset>

      {create && (
        <fieldset className="inv-ep-group">
          {/* Filed, « Sa pièce d'identité » and its file (9 b); before, the piece first (9 a). */}
          <legend className="iv-t-headline">
            {create.documentId ? texts.pieceLabel : texts.pieceFirst}
          </legend>
          {create.piece}
          {!create.documentId && <p className="iv-field__help inv-flat">{texts.pieceFirstHelp}</p>}
        </fieldset>
      )}

      <fieldset className="inv-ep-group">
        <legend className="iv-t-headline">
          {texts.identity}
          {/* A value read on a piece or the register is reported, not typed over (10 c). */}
          {card.can.report && !create && (
            <Button
              variant="tertiary"
              size="sm"
              icon="flag"
              aria-haspopup="dialog"
              onClick={() => setReporting(true)}
            >
              {texts.report.action}
            </Button>
          )}
        </legend>
        {reporting && (
          <ReportDialog
            id={id}
            personId={card.id}
            name={card.name}
            texts={texts.report}
            onClose={() => setReporting(false)}
            onDone={() => {
              setReporting(false)
              router.refresh()
            }}
            locale={locale}
          />
        )}
        <div className="inv-pair">
          {namesOpen ? (
            <>
              {proposed(
                'civility',
                Boolean(names.civility),
                <Combobox
                  id={f('civility')}
                  label={texts.civility}
                  entries={civilities}
                  error={errors.civility}
                  value={names.civility}
                  onChange={(value) => {
                    typed('civility')
                    setNames({ ...names, civility: value })
                  }}
                  locale={locale}
                />,
                (v) => civilities.find((c) => c.value === v)?.label?.toString() ?? v,
              )}
              <span aria-hidden="true" />
              {proposed(
                'lastName',
                Boolean(names.lastName),
                <TextField
                  id={f('last-name')}
                  label={texts.lastName}
                  error={errors.lastName}
                  value={names.lastName}
                  maxLength={100}
                  autoComplete="off"
                  onChange={(event) => {
                    typed('lastName')
                    setNames({ ...names, lastName: event.currentTarget.value })
                  }}
                  locale={locale}
                />,
              )}
              {proposed(
                'firstNames',
                Boolean(names.firstNames),
                <TextField
                  id={f('first-names')}
                  label={texts.firstNames}
                  error={errors.firstNames}
                  value={names.firstNames}
                  maxLength={200}
                  autoComplete="off"
                  onChange={(event) => {
                    typed('firstNames')
                    setNames({ ...names, firstNames: event.currentTarget.value })
                  }}
                  locale={locale}
                />,
              )}
            </>
          ) : (
            <>
              <TextField
                id={f('civility')}
                label={texts.civility}
                value={form.civility}
                readOnly
                help={
                  form.nameMark && !form.locked ? (
                    <Mark icon="document" text={form.nameMark} />
                  ) : undefined
                }
                locale={locale}
              />
              <TextField
                id={f('name')}
                label={texts.name}
                value={form.name}
                readOnly
                help={
                  form.nameMark && !form.locked ? (
                    <Mark icon="document" text={form.nameMark} />
                  ) : undefined
                }
                locale={locale}
              />
            </>
          )}
          {form.locked ? (
            <>
              <TextField
                id={f('birth-date')}
                label={texts.birthDate}
                value={form.locked.birthDate}
                readOnly
                locale={locale}
              />
              <TextField
                id={f('birth-place')}
                label={texts.birthPlace}
                value={form.locked.birthPlace}
                readOnly
                locale={locale}
              />
              <TextField
                id={f('nationality')}
                label={texts.nationality}
                value={form.locked.nationality}
                readOnly
                locale={locale}
              />
              {form.locked.piece && (
                <TextField
                  id={f('piece')}
                  label={texts.piece}
                  value={form.locked.piece}
                  readOnly
                  help={
                    form.locked.mark ? <Mark icon="document" text={form.locked.mark} /> : undefined
                  }
                  locale={locale}
                />
              )}
            </>
          ) : (
            !pieceHeld && (
              <>
                {proposed(
                  'birthDate',
                  Boolean(birthDate),
                  <DayField
                    key={`birth-date-${reading?.readOf('birthDate') ?? ''}`}
                    id={f('birth-date')}
                    label={texts.birthDate}
                    placeholder={texts.dayHint}
                    value={birthDate}
                    onDay={(d) => {
                      typed('birthDate')
                      setBirthDate(d)
                    }}
                    missing={errors.birthDate}
                    checked={saves}
                    error={create ? texts.errBirthWrong : texts.dateError}
                    locale={locale}
                  />,
                  dayShown,
                )}
                {proposed(
                  'birthPlace',
                  Boolean(placeOf()),
                  <BirthPlace
                    idPrefix={f('birth')}
                    countries={countries}
                    communes={communes}
                    value={birth}
                    onChange={(next) => {
                      typed('birthPlace')
                      setReadPlace(null)
                      setBirth(next)
                    }}
                    errors={
                      errors.birthPlace
                        ? birth.country === 'FR'
                          ? { commune: errors.birthPlace }
                          : birth.country
                            ? { city: errors.birthPlace }
                            : { country: errors.birthPlace }
                        : undefined
                    }
                    locale={locale}
                  />,
                )}
                {proposed(
                  'nationality',
                  Boolean(nationality),
                  <Combobox
                    id={f('nationality')}
                    label={texts.nationality}
                    entries={nationalities}
                    first={['FR']}
                    error={errors.nationality}
                    value={nationality}
                    onChange={(value) => {
                      typed('nationality')
                      setNationality(value)
                    }}
                    locale={locale}
                  />,
                  (v) => nationalities.find((n) => n.value === v)?.label?.toString() ?? v,
                )}
                {nats.slice(1).map((n, i) => (
                  <Combobox
                    // biome-ignore lint/suspicious/noArrayIndexKey: in the order added
                    key={i}
                    id={f(`nationality-${i + 1}`)}
                    label={texts.nationality}
                    entries={nationalities}
                    first={['FR']}
                    value={n}
                    onChange={(value) =>
                      setNats((list) => list.map((x, j) => (j === i + 1 ? value : x)))
                    }
                    locale={locale}
                  />
                ))}
                {nats.length < 3 && reading?.fateOf('nationality') !== 'proposed' && (
                  <div className="inv-span-all">
                    <Button
                      variant="tertiary"
                      size="sm"
                      icon="add"
                      onClick={() => setNats((list) => [...list, null])}
                    >
                      {texts.nationalityAdd}
                    </Button>
                  </div>
                )}
              </>
            )
          )}
        </div>
        {form.locked && <p className="iv-field__help inv-flat">{texts.identityRead}</p>}
        {create && reading && create.shown.some((k) => reading.fateOf(k) === 'proposed') && (
          <div>
            <Button
              variant="secondary"
              size="sm"
              icon="check"
              onClick={() => {
                for (const k of create.shown)
                  if (reading.fateOf(k) === 'proposed') reading.accept(k)
              }}
            >
              {create.acceptAll}
            </Button>
          </div>
        )}
        {piece && (
          <div className="inv-stack inv-gap8">
            <p className="iv-field__label inv-flat">{texts.pieceLabel}</p>
            {piece}
          </div>
        )}
      </fieldset>

      <fieldset className="inv-ep-group">
        <legend className="iv-t-headline">{texts.residence}</legend>
        <div className="inv-pair">
          <div className="inv-span-all">
            <TextField
              id={f('line1')}
              label={texts.address}
              value={address.line1}
              readOnly={form.addressLocked}
              error={errors.line1}
              maxLength={200}
              autoComplete="off"
              onChange={(event) => setAddress({ ...address, line1: event.currentTarget.value })}
              locale={locale}
            />
          </div>
          <TextField
            id={f('postal')}
            label={texts.postalCode}
            value={address.postalCode}
            readOnly={form.addressLocked}
            error={errors.postalCode}
            maxLength={20}
            autoComplete="off"
            onChange={(event) => setAddress({ ...address, postalCode: event.currentTarget.value })}
            locale={locale}
          />
          <TextField
            id={f('city')}
            label={texts.city}
            value={address.city}
            readOnly={form.addressLocked}
            error={errors.city}
            maxLength={100}
            autoComplete="off"
            onChange={(event) => setAddress({ ...address, city: event.currentTarget.value })}
            locale={locale}
          />
          <Combobox
            id={f('country')}
            label={texts.country}
            entries={countries}
            first={['FR']}
            disabled={form.addressLocked}
            error={errors.addressCountry}
            help={
              <>
                {texts.residenceHelp}
                {form.addressMark && (
                  <>
                    {' '}
                    <Mark icon={form.addressLocked ? 'document' : 'edit'} text={form.addressMark} />
                  </>
                )}
              </>
            }
            value={address.country}
            onChange={(value) => setAddress({ ...address, country: value })}
            locale={locale}
          />
        </div>
      </fieldset>

      {(form.functionShown || rolesOpen) && (
        <fieldset className="inv-ep-group">
          <legend className="iv-t-headline">{texts.function}</legend>
          <div className="inv-pair">
            {form.office ? (
              <TextField
                id={f('function')}
                label={texts.functionLabel}
                value={form.office}
                readOnly
                help={<Mark icon="entity" text={texts.functionRegister} />}
                locale={locale}
              />
            ) : (
              <TextField
                id={f('function')}
                label={texts.functionLabel}
                help={texts.functionExample}
                error={errors.entityFunction}
                value={entityFunction}
                maxLength={120}
                onChange={(event) => setEntityFunction(event.currentTarget.value)}
                locale={locale}
              />
            )}
            <span aria-hidden="true" />
          </div>
          <p className="iv-field__help inv-flat">{texts.functionHelp}</p>
        </fieldset>
      )}

      <fieldset className="inv-ep-group">
        <legend className="iv-t-headline">{texts.pep}</legend>
        {yesNo('pep-self', texts.pepSelf, isPep, setIsPep, errors.isPep)}
        <p className="iv-field__help inv-flat">
          {texts.pepHelp}
          {form.pepMark && (
            <>
              {' '}
              <Mark icon="edit" text={form.pepMark} />
            </>
          )}
        </p>
        {isPep && (
          <section className="iv-box inv-stack inv-gap12" aria-label={texts.pepOwn}>
            <h3 className="iv-t-headline inv-flat">{texts.pepOwn}</h3>
            <div className="inv-pair">{fnFields('own', own, setOwn)}</div>
            <Note icon="lock">{texts.pepLock}</Note>
          </section>
        )}
        {yesNo('pep-close', texts.pepClose, closeToPep, setCloseToPep, errors.closeToPep)}
        {closeToPep &&
          relatives.map((r, i) => {
            const set = (next: Relative) =>
              setRelatives((list) => list.map((x, j) => (j === i ? next : x)))
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: the boxes are in the order typed
              <section key={i} className="iv-box inv-stack inv-gap12" aria-label={texts.relative}>
                <h3 className="iv-t-headline inv-flat">{texts.relative}</h3>
                <div className="inv-pair">
                  <TextField
                    id={f(`relative-${i}-name`)}
                    label={texts.relativeName}
                    error={errors[`relatives.${i}.name`]}
                    value={r.name}
                    maxLength={200}
                    onChange={(event) => set({ ...r, name: event.currentTarget.value })}
                    locale={locale}
                  />
                  <Combobox
                    id={f(`relative-${i}-link`)}
                    label={texts.relativeLink.replace('{{name}}', card.name)}
                    entries={links}
                    error={errors[`relatives.${i}.link`]}
                    value={r.link}
                    onChange={(value) => set({ ...r, link: value })}
                    locale={locale}
                  />
                  {fnFields(`relatives.${i}`, r, (next) => set({ ...r, ...next }))}
                </div>
                <Note icon="lock">{texts.pepLock}</Note>
              </section>
            )
          })}
        {closeToPep && relatives.length < 5 && (
          <div>
            <Button
              variant="tertiary"
              size="sm"
              icon="add"
              onClick={() => setRelatives((list) => [...list, blankRelative()])}
            >
              {texts.relativeAdd}
            </Button>
          </div>
        )}
      </fieldset>

      {/* « Compléter la fiche » draws no « Détention » (10 b); « Modifier » does (10 a). */}
      {form.holding && !form.incomplete && (
        <fieldset className="inv-ep-group">
          <legend className="iv-t-headline">{texts.holding}</legend>
          <KeyValue
            stacked
            items={[
              {
                key: 'holding',
                label: texts.holdingLabel,
                value: (
                  <>
                    {form.holding.value}
                    <Mark icon="graph" text={form.holding.mark} />
                  </>
                ),
              },
            ]}
          />
        </fieldset>
      )}

      <div className="iv-foldcard__foot inv-ep-form-foot">
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
          {texts.cancel}
        </Button>
        <Button variant="primary" size="sm" onClick={save} busy={saving}>
          {form.incomplete ? texts.saveCard : texts.saveChanges}
        </Button>
      </div>
    </div>
  )
}
