'use client'

import type { Locale } from '@1vest/i18n'
import {
  Check,
  Combobox,
  type ComboEntry,
  type JourneyStep,
  PhoneField,
  phoneMessage,
  phoneProblem,
  phoneValueOf,
  TextField,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { AddressReading } from '@/app/(espace)/profil/dossier/mise-a-jour/actions'
import { PROOF_CUE } from '@/lib/cues'
import { HOST_PIECES, type HostPiece } from '../../lib/file-step'
import { Journey, type JourneyTexts } from '../journey'
import type { FoundAddress } from './actions'
import { type Address, AddressFields, type AddressTexts } from './address'
import { DayField } from './day-field'
import { type Piece, PieceDrop, type PieceSend, type PieceTexts, PieceWait } from './piece'
import { Proposed, type ReadAnswer, ReadingWait, readCount, useReading } from './reading'
import { SaveLine, StepHead } from './step-head'
import { type Save, useBlock } from './use-block'

export type ContactTexts = {
  title: string
  /** Before the proof: « Commencez par déposer… »; after it: « … est bien reçu »; hosted. */
  lead: { arrival: string; received: string; hosted: string }
  proofTitle: string
  docsTitle: string
  accepted: string
  acceptedBody: string
  hosted: string
  hostedHelp: string
  hostedOn: string
  /** Each of the host's pieces, its drop naming it (D1 v206 `CoordonneesHebergeArrivee`). */
  host: Record<HostPiece, { title: string; help?: string; drop: string }>
  keptAll: string
  /** While « Continuer » waits for the proof, or the host's attestation (D0 v150 ActionCue). */
  cue?: { proof: string; host: string }
  coords: string
  home: string
  homeHelp: string
  address: AddressTexts
  proof: string
  proofType: string
  proofTypes: ComboEntry[]
  proofDate: string
  proofDateHelp: string
  dateError: string
  tax: string
  same: string
  sameHelp: string
  reach: string
  phone: string
  phoneHelp: string
  email: string
  emailHelp: string
  wait: { title: string; body: string }
  waitHosted: { title: string; body: string }
  piece: PieceTexts
  hostPiece: PieceTexts
}

/**
 * The rail's reading of the proof (D1 `Coordonnees`, #933): the proof dropped is read, its
 * address, kind and day proposed field by field.
 */
export type ContactReader = {
  read: (documentId: string) => Promise<{ ok: true; reading: AddressReading } | { ok: false }>
  /** `{fileId}:contact`. */
  store: string
  texts: {
    arrival: string
    reading: string
    read: string
    row: string
    count: { one: string; many: string; failed: string }
    note: string
    skip: string
    source: string
    sr: string
  }
}

const ADDRESS_KEYS = ['line1', 'line2', 'postalCode', 'city', 'country'] as const
const PROOF_KEYS = ['type', 'date'] as const
type CtcKey = (typeof ADDRESS_KEYS)[number] | (typeof PROOF_KEYS)[number]
const CTC_KEYS: readonly CtcKey[] = [...ADDRESS_KEYS, ...PROOF_KEYS]

/** A reading's values as the block keeps them. */
export function contactValues(r: AddressReading): Partial<Record<CtcKey, string>> {
  const values: Partial<Record<CtcKey, string>> = {}
  for (const k of CTC_KEYS) if (r[k]) values[k] = r[k] as string
  return values
}

const objectOf = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const without = (data: Record<string, unknown>, ...keys: string[]) =>
  Object.fromEntries(Object.entries(data).filter(([key]) => !keys.includes(key)))

/**
 * INV-42 « Coordonnées » (D1 v201 `CoordonneesNonLue`, v203 `CoordonneesArrivee`, v199
 * `CoordonneesHeberge` without the reading; step 4 of the direct rail, 3 of the file on its own):
 * the proof of address first, then the address copied from it, proposed by the national address
 * base; « Je suis hébergée » puts the host's three pieces in its place. The block `contact`, and
 * of `tax_residence` the tax address the subscription form carries (rule 5).
 */
export function Contact({
  steps,
  next,
  contact,
  account,
  tax,
  pieces,
  send,
  search,
  countries,
  texts,
  journey,
  reader,
  locale,
}: {
  steps: JourneyStep[]
  next: string
  contact: { initial: Record<string, unknown>; savedAt: string | null; save: Save }
  /** The account's mobile and e-mail (`core` gives them to the holder): the phone proposed. */
  account: { phone?: string; email?: string }
  tax: { initial: Record<string, unknown>; savedAt: string | null; save: Save }
  /** The pieces the block names, with their names in the file. */
  pieces: { proof: Piece | null } & Record<HostPiece, Piece | null>
  send: { proof: PieceSend } & Record<HostPiece, PieceSend>
  search: (text: string) => Promise<FoundAddress[]>
  countries: readonly ComboEntry[]
  texts: ContactTexts
  journey: JourneyTexts
  /** The proof read, its values proposed (D1 `Coordonnees`). */
  reader?: ContactReader
  locale: Locale
}) {
  const router = useRouter()
  // The account's mobile is proposed while the block has none: « Continuer » saves it.
  const proposed = typeof contact.initial.phone !== 'string' && Boolean(account.phone)
  const block = useBlock(
    proposed ? { ...contact.initial, phone: account.phone } : contact.initial,
    contact.save,
    contact.savedAt,
    { unsaved: proposed, kind: 'contact' },
  )
  const taxBlock = useBlock(tax.initial, tax.save, tax.savedAt, { kind: 'tax_residence' })
  const { data, change } = block
  const [held, setHeld] = useState(pieces)
  const [leaving, setLeaving] = useState(false)
  const [phoneFault, setPhoneFault] = useState<string | null>(null)
  const arrived = useRef(false)
  const hosted = data.hosted === true
  const host = objectOf(data.host)
  // The fields open with the piece the address is copied from: the proof, or the attestation.
  const open = hosted ? held.attestationDocumentId !== null : held.proof !== null
  // The proof's reading (D1 `Coordonnees`): only what she accepts or types goes into the block.
  const rail = useReading<CtcKey>(reader?.store ?? '', [held.proof?.id ?? null])
  const readOn = reader !== undefined && !hosted
  const partOf = (k: CtcKey) =>
    (PROOF_KEYS as readonly string[]).includes(k) ? 'proof' : 'address'
  const put = (base: Record<string, unknown>, k: CtcKey, value: string | undefined) => {
    const part = objectOf(base[partOf(k)])
    return {
      ...base,
      [partOf(k)]: value === undefined ? without(part, k) : { ...part, [k]: value },
    }
  }
  const latest = useRef(data)
  latest.current = data
  let shown = data
  if (readOn)
    for (const k of CTC_KEYS) {
      const read = rail.readOf(k)
      if (rail.fateOf(k) === 'proposed' && read !== undefined) shown = put(shown, k, read)
    }
  const proof = objectOf(shown.proof)
  const acceptRead = (k: CtcKey) => {
    const read = rail.readOf(k)
    if (read === undefined) return
    rail.accept(k)
    // #335: the block holds the reading as read, every value accepted and nothing typed where
    // nothing was read: the save says so.
    const base = latest.current
    const whole = CTC_KEYS.every((o) =>
      o === k
        ? true
        : rail.fateOf(o) === null
          ? !String(objectOf(base[partOf(o)])[o] ?? '').trim()
          : rail.fateOf(o) === 'accepted',
    )
    change(put(base, k, read), whole ? rail.fromOf(k) : undefined)
  }
  const undoRead = (k: CtcKey) => {
    rail.undo(k)
    change(put(latest.current, k, undefined))
  }
  const dayOfRead = (v: string) => v.split('-').reverse().join('/')
  const labelIn = (entries: readonly ComboEntry[]) => (v: string) =>
    String(entries.find((e) => e.value === v)?.label ?? v)
  const shownOf: Partial<Record<CtcKey, (v: string) => string>> = {
    date: dayOfRead,
    type: labelIn(texts.proofTypes),
    country: labelIn(countries),
  }
  const proposedField = (k: CtcKey, node: ReactNode, filled?: boolean) =>
    readOn && reader ? (
      <Proposed
        field={k}
        reading={rail}
        shown={shownOf[k]}
        filled={filled ?? typeof objectOf(data[partOf(k)])[k] === 'string'}
        source={reader.texts.source}
        onAccept={() => acceptRead(k)}
        onUndo={() => undoRead(k)}
        locale={locale}
      >
        {node}
      </Proposed>
    ) : (
      node
    )

  // The piece just received opens the fields: the focus goes to « Adresse ».
  useEffect(() => {
    if (!open || !arrived.current) return
    arrived.current = false
    document.getElementById('inv-ctc-home-line1')?.focus()
  }, [open])

  const setIn = (part: 'proof' | 'host', field: string, value: unknown) => {
    if (part === 'proof' && readOn) rail.typed(field as CtcKey)
    const inner = { ...objectOf(data[part]) }
    if (value === undefined || value === null || value === '') delete inner[field]
    else inner[field] = value
    change({ ...data, [part]: inner })
  }
  // A piece received today: `core` writes its origin and its day again.
  const proofFiled = (piece: Piece) => {
    if (!open) arrived.current = true
    setHeld((h) => ({ ...h, proof: piece }))
    const before = objectOf(data.proof)
    // Read, a new proof keeps nothing of the old one's kind and day: its reading proposes them.
    const kept = readOn ? {} : without(before, 'source', 'receivedOn')
    change({ ...data, proof: { ...kept, documentId: piece.id } })
    // The proof read (D1 `Coordonnees`): a new proof, a new reading.
    if (readOn && reader) {
      const run = async (): Promise<ReadAnswer<CtcKey>> => {
        const answer = await reader.read(piece.id)
        return answer.ok
          ? { ok: true, values: contactValues(answer.reading), count: answer.reading.read }
          : { ok: false }
      }
      rail.start(piece.id, run)
    }
  }
  const proofRemoved = () => {
    if (held.proof) rail.drop(held.proof.id)
    setHeld((h) => ({ ...h, proof: null }))
    change({ ...data, proof: without(objectOf(data.proof), 'documentId', 'source', 'receivedOn') })
  }
  const hostFiled = (key: HostPiece) => (piece: Piece) => {
    if (!open && key === 'attestationDocumentId') arrived.current = true
    setHeld((h) => ({ ...h, [key]: piece }))
    change({ ...data, host: { ...without(host, 'source', 'receivedOn'), [key]: piece.id } })
  }
  const hostRemoved = (key: HostPiece) => () => {
    setHeld((h) => ({ ...h, [key]: null }))
    change({ ...data, host: without(host, key) })
  }
  const taxSame = taxBlock.data.sameAddress !== false
  const goOn = async () => {
    // A number that is no mobile of its country is not saved as the file's: the field says why.
    const shown =
      typeof data.phone === 'string' ? phoneValueOf(data.phone, undefined, locale) : null
    const problem = shown ? phoneProblem(shown, false) : null
    if (shown && problem) return setPhoneFault(phoneMessage(problem, shown.country, locale))
    setLeaving(true)
    const [one, two] = await Promise.all([block.settle(), taxBlock.settle()])
    if (one && two) router.push(next)
    else setLeaving(false)
  }
  // One line says how both blocks are saved: the failure of either, else the later save.
  const view =
    taxBlock.view.state !== 'saved'
      ? taxBlock.view
      : block.view.state !== 'saved'
        ? block.view
        : (taxBlock.view.at ?? '') > (block.view.at ?? '')
          ? taxBlock.view
          : block.view
  const retry = () => {
    if (block.view.state === 'error') void block.retry()
    if (taxBlock.view.state === 'error') void taxBlock.retry()
  }
  const saveLine = <SaveLine view={view} onRetry={retry} locale={locale} />
  const email = typeof data.email === 'string' ? data.email : account.email
  const lead = hosted
    ? texts.lead.hosted
    : readOn && reader
      ? !open
        ? reader.texts.arrival
        : rail.status === 'reading'
          ? reader.texts.reading
          : rail.status === 'read'
            ? reader.texts.read
            : texts.lead.received
      : open
        ? texts.lead.received
        : texts.lead.arrival
  return (
    <Journey
      fields="required"
      steps={steps}
      save={saveLine}
      next={{
        href: next,
        // Nothing read is kept until accepted: « Continuer » waits for every value proposed.
        blocked: !open || (readOn && (rail.status === 'reading' || rail.pending)),
        cue:
          open || !texts.cue
            ? undefined
            : { name: PROOF_CUE, reason: hosted ? texts.cue.host : texts.cue.proof },
        onClick: () => void goOn(),
        busy: leaving,
      }}
      texts={journey}
      locale={locale}
    >
      <div className="inv-journey-body inv-top">
        <StepHead
          title={texts.title}
          lead={lead}
          received={open}
          view={view}
          onRetry={retry}
          locale={locale}
        />
        <div className="inv-file-cols inv-file-cols--contact">
          <section className="inv-stack inv-gap12" aria-labelledby="inv-ctc-docs">
            <h2 className="iv-t-headline" id="inv-ctc-docs">
              {hosted ? texts.docsTitle : texts.proofTitle}
            </h2>
            {hosted ? (
              <>
                <Check
                  label={texts.hosted}
                  description={texts.hostedOn}
                  checked
                  onChange={() => change({ ...data, hosted: false })}
                />
                {HOST_PIECES.map((key, n) => (
                  <section
                    key={key}
                    className="inv-stack inv-gap8"
                    aria-labelledby={`inv-ctc-${key}`}
                  >
                    <h3 className="iv-t-subhead inv-strong" id={`inv-ctc-${key}`}>
                      {`${n + 1}. ${texts.host[key].title}`}
                    </h3>
                    {texts.host[key].help && (
                      <p className="iv-t-footnote iv-muted inv-flat">{texts.host[key].help}</p>
                    )}
                    <PieceDrop
                      piece={held[key]}
                      send={send[key]}
                      onFiled={hostFiled(key)}
                      onRemove={hostRemoved(key)}
                      texts={{ ...texts.hostPiece, drop: texts.host[key].drop }}
                      locale={locale}
                      cue={!open && key === 'attestationDocumentId' ? PROOF_CUE : undefined}
                      kept={false}
                    />
                    {/* Its date opens with the fields, once the attestation is in (D1 v206). */}
                    {key === 'proofDocumentId' && open && (
                      <DayField
                        id="inv-ctc-host-date"
                        label={texts.proofDate}
                        value={typeof host.proofDate === 'string' ? host.proofDate : undefined}
                        onDay={(day) => setIn('host', 'proofDate', day)}
                        help={texts.proofDateHelp}
                        error={texts.dateError}
                        locale={locale}
                      />
                    )}
                  </section>
                ))}
                <p className="iv-t-caption iv-muted inv-flat">{texts.keptAll}</p>
              </>
            ) : (
              <>
                <PieceDrop
                  piece={held.proof}
                  send={send.proof}
                  onFiled={proofFiled}
                  onRemove={proofRemoved}
                  texts={texts.piece}
                  locale={locale}
                  cue={open ? undefined : PROOF_CUE}
                  read={
                    readOn && reader && held.proof
                      ? {
                          running:
                            rail.status === 'reading' && rail.countOf(held.proof.id) === null,
                          message: readCount(rail.countOf(held.proof.id), reader.texts.count),
                          texts: { running: reader.texts.row },
                        }
                      : undefined
                  }
                />
                <div className="iv-box inv-stack inv-gap8 inv-bank-know">
                  <h3 className="iv-t-headline">{texts.accepted}</h3>
                  <p className="iv-t-footnote inv-flat">{texts.acceptedBody}</p>
                </div>
                <div className="inv-bank-know">
                  <Check
                    label={texts.hosted}
                    description={texts.hostedHelp}
                    checked={false}
                    onChange={() => change({ ...data, hosted: true })}
                  />
                </div>
              </>
            )}
          </section>
          <section className="inv-stack inv-gap24" aria-labelledby="inv-ctc-coords">
            <h2 className="iv-t-headline" id="inv-ctc-coords">
              {texts.coords}
            </h2>
            {!open ? (
              <PieceWait {...(hosted ? texts.waitHosted : texts.wait)} />
            ) : readOn && reader && rail.waiting ? (
              <ReadingWait
                label={reader.texts.sr}
                note={reader.texts.note}
                skip={reader.texts.skip}
                onSkip={rail.skip}
              />
            ) : (
              <>
                <section className="inv-stack inv-gap12" aria-labelledby="inv-ctc-home">
                  <h3 className="iv-t-subhead inv-strong" id="inv-ctc-home">
                    {texts.home}
                  </h3>
                  <p className="iv-t-footnote iv-muted inv-flat">{texts.homeHelp}</p>
                  <AddressFields
                    id="inv-ctc-home"
                    value={objectOf(shown.address) as Address}
                    // What she types goes on the block's address, never a value still proposed.
                    onChange={(address) => {
                      const mine = { ...objectOf(data.address) }
                      for (const k of ADDRESS_KEYS) {
                        if (rail.fateOf(k) === 'proposed' && address[k] === rail.readOf(k)) continue
                        if (address[k] === undefined) delete mine[k]
                        else mine[k] = address[k]
                      }
                      change({ ...data, address: mine })
                    }}
                    search={search}
                    countries={countries}
                    texts={texts.address}
                    wrap={(k, node) =>
                      proposedField(
                        k,
                        node,
                        // « Complément d'adresse » is optional: not read, it says nothing.
                        k === 'line2' && rail.readOf(k) === undefined ? true : undefined,
                      )
                    }
                    onTyped={(fields) => {
                      if (readOn) for (const k of fields) rail.typed(k)
                    }}
                    locale={locale}
                  />
                </section>
                {!hosted && (
                  <section className="inv-stack inv-gap12" aria-labelledby="inv-ctc-proof">
                    <h3 className="iv-t-subhead inv-strong" id="inv-ctc-proof">
                      {texts.proof}
                    </h3>
                    <div className="inv-pair">
                      <div className="inv-wide">
                        {proposedField(
                          'type',
                          <Combobox
                            id="inv-ctc-proof-type"
                            label={texts.proofType}
                            entries={texts.proofTypes}
                            value={typeof proof.type === 'string' ? proof.type : null}
                            onChange={(type) => setIn('proof', 'type', type)}
                            locale={locale}
                          />,
                        )}
                      </div>
                      {proposedField(
                        'date',
                        <DayField
                          key={`date-${rail.readOf('date') ?? ''}`}
                          id="inv-ctc-proof-date"
                          label={texts.proofDate}
                          value={typeof proof.date === 'string' ? proof.date : undefined}
                          onDay={(day) => setIn('proof', 'date', day)}
                          help={texts.proofDateHelp}
                          error={texts.dateError}
                          locale={locale}
                        />,
                      )}
                    </div>
                  </section>
                )}
                <section className="inv-stack inv-gap8" aria-labelledby="inv-ctc-tax">
                  <h3 className="iv-t-subhead inv-strong" id="inv-ctc-tax">
                    {texts.tax}
                  </h3>
                  <Check
                    label={texts.same}
                    description={texts.sameHelp}
                    checked={taxSame}
                    onChange={(event) =>
                      taxBlock.change(
                        event.currentTarget.checked
                          ? { ...without(taxBlock.data, 'taxAddress'), sameAddress: true }
                          : { ...taxBlock.data, sameAddress: false },
                      )
                    }
                  />
                  {!taxSame && (
                    <AddressFields
                      id="inv-ctc-tax"
                      value={objectOf(taxBlock.data.taxAddress) as Address}
                      onChange={(taxAddress) => taxBlock.change({ ...taxBlock.data, taxAddress })}
                      search={search}
                      countries={countries}
                      texts={texts.address}
                      locale={locale}
                    />
                  )}
                </section>
                <section className="inv-stack inv-gap12" aria-labelledby="inv-ctc-reach">
                  <h3 className="iv-t-subhead inv-strong" id="inv-ctc-reach">
                    {texts.reach}
                  </h3>
                  <div className="inv-pair">
                    <PhoneField
                      id="inv-ctc-phone"
                      label={texts.phone}
                      help={
                        account.phone && data.phone === account.phone ? texts.phoneHelp : undefined
                      }
                      defaultValue={typeof data.phone === 'string' ? data.phone : ''}
                      error={phoneFault ?? undefined}
                      onChange={(_value, phone) => {
                        setPhoneFault(null)
                        change(phone ? { ...data, phone } : without(data, 'phone'))
                      }}
                      locale={locale}
                    />
                    {email && (
                      <TextField
                        id="inv-ctc-email"
                        type="email"
                        autoComplete="email"
                        label={texts.email}
                        help={texts.emailHelp}
                        value={email}
                        readOnly
                        locale={locale}
                      />
                    )}
                  </div>
                </section>
              </>
            )}
          </section>
        </div>
      </div>
    </Journey>
  )
}
