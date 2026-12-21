'use client'

import type { Locale } from '@1vest/i18n'
import { BIC, ibanValid } from '@1vest/places'
import { Check, groupIban, Icon, type JourneyStep, Note, TextField } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { RIB_CUE } from '@/lib/cues'
import { inCountry } from '../../lib/country-in'
import { Journey, type JourneyTexts } from '../journey'
import { type Piece, PieceDrop, type PieceSend, type PieceTexts, PieceWait } from './piece'
import { Proposed, type ReadAnswer, ReadingWait, readCount, useReading } from './reading'
import { StepContact, type StepContactProps } from './step-contact'
import { SaveLine, StepHead } from './step-head'
import { type Save, useBlock } from './use-block'

export type BankTexts = {
  title: string
  lead: string
  rib: string
  knowTitle: string
  know: string[]
  account: string
  iban: string
  ibanHelp: string
  ibanError: string
  bic: string
  bicHelp: string
  bicError: string
  /** D1 v213 `BanqueBicPays`: a BIC of another country than the IBAN, a warning only. */
  bicCountry: string
  /** D1 v214 `BanqueHorsUe`: the account's country, « {{where}} », outside the EU and the EEA. */
  outside: { title: string; body: string }
  holder: string
  joint: string
  lock: string
  waitTitle: string
  waitBody: string
  piece: PieceTexts
  /** While « Continuer » waits for the bank details (D0 v150 ActionCue). */
  cue?: string
}

/**
 * The rail's reading of the RIB (D1 `Banque`, #933): its IBAN, BIC and holder proposed field by
 * field. A reading accepted here is not yet said to `core` as such (#349: `core` names a RIB's
 * reading apart from the file's other pieces).
 */
export type BankReader = {
  read: (documentId: string) => Promise<
    | {
        ok: true
        reading: {
          iban: string | null
          bic: string | null
          accountHolder: string | null
          read: number
        }
      }
    | { ok: false }
  >
  /** `{fileId}:bank_details`. */
  store: string
  texts: {
    row: string
    count: { one: string; many: string; failed: string }
    pending: string
    note: string
    skip: string
    source: string
    sr: string
  }
}
type BankKey = 'iban' | 'bic' | 'accountHolder'
const BANK_KEYS: readonly BankKey[] = ['iban', 'bic', 'accountHolder']
const without = (data: Record<string, unknown>, ...keys: string[]) =>
  Object.fromEntries(Object.entries(data).filter(([k]) => !keys.includes(k)))

/** A BIC as `core` keeps it (`bic_format`): 4 letters, the country, 2 letters or digits, 3 more. */
export { BIC }

const bicOf = (text: string) => text.replace(/\s+/g, '').toUpperCase()

/**
 * A BIC's country as `core` reads it (`bicCountry`, `bic_country`): its 5th and 6th letters, the
 * French overseas territories read as France and the Crown dependencies as the United Kingdom.
 */
const BIC_COUNTRY_OF: Record<string, string> = {
  ...Object.fromEntries(
    ['GP', 'MQ', 'GF', 'RE', 'YT', 'PM', 'BL', 'MF', 'NC', 'PF', 'WF', 'TF'].map((c) => [c, 'FR']),
  ),
  JE: 'GB',
  GG: 'GB',
  IM: 'GB',
}
/**
 * The European Union and the European Economic Area by the IBAN's country, `core`'s list
 * (`files/fields.ts` `EEA`): an account in France's overseas regions has a French IBAN.
 */
const EEA = new Set([
  ...['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE'],
  ...['IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'],
  ...['IS', 'LI', 'NO'],
])

/**
 * INV-45 rule 3: the country of a whole IBAN when it is outside the EU and the EEA (« CH »), the
 * account then handled with our team; null for one inside, or an IBAN not whole yet.
 */
export function ibanOutsideEea(iban: string): string | null {
  const i = iban.replace(/\s+/g, '').toUpperCase()
  if (!ibanValid(i)) return null
  const country = i.slice(0, 2)
  return EEA.has(country) ? null : country
}

export function bicOtherCountry(bic: string, iban: string): boolean {
  const b = bicOf(bic)
  const i = iban.replace(/\s+/g, '').toUpperCase()
  if (!BIC.test(b) || !ibanValid(i)) return false
  const country = b.slice(4, 6)
  return (BIC_COUNTRY_OF[country] ?? country) !== i.slice(0, 2)
}

/** An IBAN as `core` checks it, shared with the back office's entry (`@1vest/places`). */
export { ibanValid }

/**
 * INV-45 « Coordonnées bancaires » (D1 v201 `BanqueNonLue`, v203 `BanqueArrivee` and
 * `BanqueBic`; step 7 of the direct rail, 6 of the file on its own): the RIB first, then the
 * IBAN, the BIC and the holder copied from it, which 1vest's teams compare with the piece. The
 * BIC is typed: no table deduces it from the IBAN. The block `bank_details` is saved as it goes.
 */
export function Bank({
  steps,
  next,
  initial,
  savedAt,
  save,
  piece: firstPiece,
  send,
  texts,
  journey,
  contact,
  reader,
  locale,
}: {
  steps: JourneyStep[]
  next: string
  initial: Record<string, unknown>
  savedAt: string | null
  save: Save
  /** The RIB the block names, with its name in the file. */
  piece: Piece | null
  send: PieceSend
  texts: BankTexts
  journey: JourneyTexts
  /** Her request for an account outside the EU and the EEA (`outside_eea`, D1 v214). */
  contact?: StepContactProps
  /** The RIB read, its values proposed (D1 `Banque`). */
  reader?: BankReader
  locale: Locale
}) {
  const router = useRouter()
  const block = useBlock(initial, save, savedAt, { kind: 'bank_details' })
  const { data, change } = block
  const [piece, setPiece] = useState(firstPiece)
  const [leaving, setLeaving] = useState(false)
  const [iban, setIban] = useState(() =>
    typeof data.iban === 'string' ? groupIban(data.iban) : '',
  )
  const [bicLeft, setBicLeft] = useState(false)
  const [ibanLeft, setIbanLeft] = useState(false)
  const arrived = useRef(false)
  const where = (iso: string) =>
    inCountry(
      iso,
      new Intl.DisplayNames([locale === 'en' ? 'en-GB' : 'fr-FR'], { type: 'region' }).of(iso) ??
        iso,
      locale,
    )
  // The RIB's reading (D1 `Banque`): only what she accepts or types goes into the block.
  const rail = useReading<BankKey>(reader?.store ?? '', [piece?.id ?? null])
  const proposedNow = (k: BankKey) => (rail.fateOf(k) === 'proposed' ? rail.readOf(k) : undefined)
  const ibanRead = proposedNow('iban')
  const ibanShown = ibanRead === undefined ? iban : groupIban(ibanRead)
  // An account outside the EU and the EEA is kept, and the order goes on with our team (v214).
  const outside = ibanOutsideEea(ibanShown)
  const text = (field: string) =>
    proposedNow(field as BankKey) ??
    (typeof data[field] === 'string' ? (data[field] as string) : '')
  const acceptRead = (k: BankKey) => {
    const read = rail.readOf(k)
    if (read === undefined) return
    rail.accept(k)
    if (k === 'iban') setIban(groupIban(read))
    change({ ...latest.current, [k]: read })
  }
  const undoRead = (k: BankKey) => {
    rail.undo(k)
    if (k === 'iban') setIban('')
    const { [k]: _gone, ...rest } = latest.current
    change(rest)
  }
  const latest = useRef(data)
  latest.current = data
  const proposedField = (k: BankKey, node: ReactNode) =>
    reader ? (
      <Proposed
        field={k}
        reading={rail}
        shown={k === 'iban' ? groupIban : undefined}
        filled={typeof data[k] === 'string' && data[k] !== ''}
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

  // A RIB just received opens the fields: the focus goes to the IBAN, as the drop zone goes.
  useEffect(() => {
    if (!piece || !arrived.current) return
    arrived.current = false
    document.getElementById('inv-bank-iban')?.focus()
  }, [piece])

  const set = (field: string, value: unknown) => {
    if ((BANK_KEYS as readonly string[]).includes(field)) rail.typed(field as BankKey)
    const nextData = { ...data }
    if (value === null || value === undefined || value === '') delete nextData[field]
    else nextData[field] = value
    change(nextData)
  }
  const filed = (received: Piece) => {
    arrived.current = true
    setPiece(received)
    // A new RIB is received today: `core` writes its origin and day again.
    const { source: _source, receivedOn: _day, ...rest } = data
    // Read, a new RIB keeps nothing of the old account: its reading proposes it again.
    const kept = reader ? without(rest, ...BANK_KEYS) : rest
    change({ ...kept, documentId: received.id })
    // The RIB read (D1 `Banque`): a new RIB, a new reading.
    if (reader) {
      const run = async (): Promise<ReadAnswer<BankKey>> => {
        const answer = await reader.read(received.id)
        if (!answer.ok) return { ok: false }
        const values: Partial<Record<BankKey, string>> = {}
        for (const k of BANK_KEYS) if (answer.reading[k]) values[k] = answer.reading[k] as string
        return { ok: true, values, count: answer.reading.read }
      }
      rail.start(received.id, run)
    }
  }
  const removed = () => {
    if (piece) rail.drop(piece.id)
    setPiece(null)
    const { documentId: _id, source: _source, receivedOn: _day, ...rest } = data
    change(rest)
  }
  const goOn = async () => {
    setLeaving(true)
    if (await block.settle()) router.push(next)
    else setLeaving(false)
  }
  const bic = text('bic')
  const ibanWrong = ibanLeft && iban.trim() !== '' && !ibanValid(iban)
  const bicWrong = bicLeft && bic !== '' && !BIC.test(bicOf(bic))
  // Once the field is left, as its error: a warning that does not hold « Continuer ».
  const bicElsewhere = bicLeft && bicOtherCountry(bic, ibanShown)
  const saveLine = <SaveLine view={block.view} onRetry={() => void block.retry()} locale={locale} />
  return (
    <Journey
      fields="required"
      steps={steps}
      save={saveLine}
      next={{
        href: next,
        // Nothing read is kept until accepted: « Continuer » waits for every value proposed.
        blocked: !piece || (reader !== undefined && (rail.status === 'reading' || rail.pending)),
        cue: piece || !texts.cue ? undefined : { name: RIB_CUE, reason: texts.cue },
        onClick: () => void goOn(),
        busy: leaving,
      }}
      texts={journey}
      locale={locale}
    >
      <div className="inv-journey-body inv-top">
        <StepHead
          title={texts.title}
          lead={texts.lead}
          received={Boolean(piece)}
          view={block.view}
          onRetry={() => void block.retry()}
          locale={locale}
        />
        <div className="inv-file-cols inv-file-cols--piece">
          <section className="inv-stack inv-gap12" aria-labelledby="inv-bank-rib">
            <h2 className="iv-t-headline" id="inv-bank-rib">
              {texts.rib}
            </h2>
            <PieceDrop
              piece={piece}
              send={send}
              onFiled={filed}
              onRemove={removed}
              texts={texts.piece}
              locale={locale}
              cue={piece ? undefined : RIB_CUE}
              read={
                reader && piece
                  ? {
                      running: rail.status === 'reading' && rail.countOf(piece.id) === null,
                      message: readCount(rail.countOf(piece.id), reader.texts.count),
                      texts: { running: reader.texts.row },
                    }
                  : undefined
              }
            />
            <div className="iv-box inv-stack inv-gap8 inv-bank-know">
              <h3 className="iv-t-headline">{texts.knowTitle}</h3>
              <ul className="iv-t-footnote inv-bank-know__list">
                {texts.know.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </section>
          <section className="inv-stack inv-gap20" aria-labelledby="inv-bank-account">
            <h2 className="iv-t-headline" id="inv-bank-account">
              {texts.account}
            </h2>
            {piece && reader && rail.waiting ? (
              <ReadingWait
                label={reader.texts.sr}
                note={reader.texts.note}
                skip={reader.texts.skip}
                onSkip={rail.skip}
              />
            ) : piece ? (
              <>
                {proposedField(
                  'iban',
                  <TextField
                    id="inv-bank-iban"
                    label={texts.iban}
                    help={texts.ibanHelp}
                    error={ibanWrong ? texts.ibanError : undefined}
                    value={ibanShown}
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={50}
                    onChange={(event) => {
                      rail.typed('iban')
                      setIban(event.currentTarget.value)
                      // Only a whole IBAN is saved: on a file `core` keeps, an account changed ends
                      // the direct debits not yet collected, and a half-typed one must never do it.
                      const typed = event.currentTarget.value.replace(/\s+/g, '').toUpperCase()
                      if (ibanValid(typed)) set('iban', typed)
                    }}
                    onBlur={() => {
                      setIban(groupIban(iban.toUpperCase()))
                      setIbanLeft(true)
                    }}
                    locale={locale}
                  />,
                )}
                {outside && (
                  <StepContact
                    id="inv-bank-outside"
                    title={texts.outside.title}
                    body={texts.outside.body.replace('{{where}}', where(outside))}
                    contact={contact}
                    locale={locale}
                  />
                )}
                <div>
                  {proposedField(
                    'bic',
                    <TextField
                      id="inv-bank-bic"
                      label={texts.bic}
                      help={texts.bicHelp}
                      error={bicWrong ? texts.bicError : undefined}
                      value={bic}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={20}
                      onChange={(event) => set('bic', event.currentTarget.value.toUpperCase())}
                      onBlur={() => setBicLeft(true)}
                      locale={locale}
                    />,
                  )}
                  <div role="status" className="inv-bic-note">
                    {bicElsewhere && <Note icon="warning">{texts.bicCountry}</Note>}
                  </div>
                </div>
                {proposedField(
                  'accountHolder',
                  <TextField
                    id="inv-bank-holder"
                    label={texts.holder}
                    value={text('accountHolder')}
                    autoComplete="off"
                    maxLength={200}
                    onChange={(event) => set('accountHolder', event.currentTarget.value)}
                    locale={locale}
                  />,
                )}
                <Check
                  label={texts.joint}
                  checked={data.jointAccount === true}
                  onChange={(event) => set('jointAccount', event.currentTarget.checked)}
                />
                <p className="iv-note">
                  <Icon name="lock" />
                  <span>{texts.lock}</span>
                </p>
                {reader && rail.pending && <Note>{reader.texts.pending}</Note>}
              </>
            ) : (
              <PieceWait title={texts.waitTitle} body={texts.waitBody} />
            )}
          </section>
        </div>
      </div>
    </Journey>
  )
}
