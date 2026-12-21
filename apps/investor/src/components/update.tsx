'use client'

import type { Locale } from '@1vest/i18n'
import {
  ActionBar,
  Badge,
  Button,
  ButtonLink,
  Combobox,
  type ComboEntry,
  FieldsNote,
  Icon,
  type IconName,
  IllustrationSlot,
  KeyValue,
  List,
  ListItem,
  Mark,
  OtpField,
  StatusBanner,
  TextButton,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState, useTransition } from 'react'
import type { AddressReading } from '@/app/(espace)/profil/dossier/mise-a-jour/actions'
import { cardBack } from './app-card'
import type { FoundAddress, Saved } from './file/actions'
import { type Address, AddressFields, type AddressTexts } from './file/address'
import { sameAsRead } from './file/as-read'
import { DayField } from './file/day-field'
import { type Piece, PieceDrop, type PieceSend, type PieceTexts } from './file/piece'
import { TaxStatus, type TaxTexts } from './file/tax-status'
import { BLOCK_SAVED_EVENT } from './file/use-block'
import { type CancelTexts, CancelUpdate } from './update-open'

/**
 * INV-106 « Mise à jour de vos informations » (S-E; D1 v228 `MiseAJour`, `MiseAJourCode`,
 * `MMiseAJour`, `MiseAJourRevue`): the blocks a declared change asks completed in place (the
 * proof of address, read, then the address checked; the tax block certified anew), the rest of
 * the file confirmed block by block, and the count of what is left in the action bar. All done,
 * the bar goes and the code box of INV-48 signs the sending (`MiseAJourCode`).
 */

/** A block of « Le reste de votre dossier »: confirmed as it stands, or changed in its step. */
export type RestCard = {
  /** The anchor the action bar's « Suivant » leads to. */
  id: string
  blockIds: string[]
  title: string
  icon: IconName
  /** What it holds now, in one line. */
  meta: string
  /** Confirmed since the update opened. */
  done: boolean
  /** Given anew by her since the update opened (not only confirmed): in review once sent. */
  changed?: boolean
  /** « Confirmée par vous le … », once done before this visit. */
  doneText: string
  /** « Confirmée par vous à l'instant ». */
  nowText: string
  /** INV-44 or INV-45, where « Modifier » leads, for a block not opened in place. */
  edit: string | null
  /**
   * Identité and Situation (D1 v228): « Modifier » opens the block in place, its fields saved as
   * they are given; « Fermer » folds it and reads the file again.
   */
  editor?: ReactNode
  /**
   * #345 (D1 v234 `MiseAJourCompteSaisi`): an account 1vest entered, awaiting her code. Its one
   * action leads to INV-101's code; it is not a point of the update, nor confirmed with the rest.
   */
  entered?: { badge: string; action: string; href: string }
  /**
   * #974 (D1 suite v16 `MiseAJourOuverte`): changed since an update she opened herself, its line
   * « Nouveau téléphone : … · enregistré à … » under the badge « Modifiée ».
   */
  changedMeta?: string
}

/** The rows of the contact card as they read (D1 v228 `MiseAJour`). */
export type ContactRows = {
  /** « Remplacera 14 rue des Tanneurs, 69005 Lyon », or null with no former address. */
  replaces: string | null
  /** Her home address once checked, with its proof (`MiseAJourCode`). */
  home: string | null
  proof: string | null
  tax: { value: string; mark: string }
  phone: { value: string; mark: string }
}

export type UpdateTexts = {
  head: { title: string; lead: string; ready: string }
  /** Past its date (D1 v232 `MiseAJourRetard`), `late`: the padlock's banner. */
  banner: { title: string; body: string; late?: boolean } | null
  state: { todo: string; confirm: string; done: string }
  contact: string
  home: string
  homePending: string
  homeRead: string
  homeCheck: string
  homeSave: string
  checkedNow: string
  proof: string
  proofBy: string
  proofReading: string
  proofUnread: string
  taxAddress: string
  phone: string
  edit: string
  /** « Fermer », once a block is open in place. */
  close: string
  taxBlock: string
  taxOpened: string | null
  rest: string
  confirm: string
  restFailed: string
  bar: { send: string; hint: string }
  code: {
    title: string
    lead: string
    body: string
    label: string
    sent: string
    resend: string
    wrong: { one: string; other: string }
    attempts: { title: string; body: string }
    expired: { title: string; body: string }
  }
  failed: string
  review?: {
    all: string
    allBody: string
    exact: string
  }
  /**
   * An update she opened to change a block (#958): « En modification », the block's point, and the
   * line under « Le reste de votre dossier », whose parts stay valid.
   */
  settled?: { state: string; intro: string }
  /**
   * The line under « Le reste de votre dossier » when it is to confirm: the review date come during
   * an update she opened (#974), « Pour la revue, confirmez chaque partie… ».
   */
  restIntro?: string
  /** #974: a part changed (« Modifiée »), and the bar once her change is saved. */
  open?: { changed: string; saved: string; cancel: CancelTexts }
}

export type UpdateProps = {
  /**
   * The card whose editor is open on arrival: INV-101's « Modifier » on her situation
   * (`?modifier=situation`, #920 lot 5) lands on `u-situation`'s INV-43.
   */
  editFirst?: string
  /** A declared change: its two blocks (or one, for an address in France). */
  change: {
    kind: 'country' | 'address'
    contact: {
      done: boolean
      initial: Record<string, unknown>
      rows: ContactRows
      send: PieceSend
      read: (documentId: string) => Promise<{ ok: true; reading: AddressReading } | { ok: false }>
      save: (data: Record<string, unknown>, options?: { readingOf?: string }) => Promise<Saved>
      search: (text: string) => Promise<FoundAddress[]>
      countries: readonly ComboEntry[]
      proofTypes: readonly ComboEntry[]
      /** The proof's kind and date, given by her when the reading gives them not (INV-42's). */
      proofFields: { type: string; date: string; dateHelp: string; dateError: string }
      address: AddressTexts
      piece: PieceTexts
    }
    tax: {
      done: boolean
      initial: Record<string, unknown>
      savedAt: string | null
      proposed: boolean
      save: (data: Record<string, unknown>) => Promise<Saved>
      countries: ComboEntry[]
      texts: TaxTexts
    } | null
  } | null
  /** The review with no change (D1 v228 `MiseAJourRevue`): the identity card, to complete. */
  identity: {
    box: ReactNode
    /** Its new piece saved since the update opened: no longer a point to treat. */
    done: boolean
    title: string
  } | null
  /**
   * An update she opened to change a block (#958, D1 suite v12 `MiseAJourSituation`): its box,
   * open first; the one point with a piece that ends soon. The rest stays valid: « À jour », with
   * « Modifier » only, no « Confirmer » nor « Tout est exact », and no point of the update.
   */
  editing?: {
    box: ReactNode
    /** Given anew by her since the update opened. */
    done: boolean
    title: string
    /** Its anchor, `u-situation`. */
    id: string
    /** The block's kind, whose save in place treats the point (`BLOCK_SAVED_EVENT`). */
    kind: string
  } | null
  rest: RestCard[]
  confirmBlocks: (blockIds: string[]) => Promise<{ ok: boolean }>
  /** « Tout est exact » (`MiseAJourRevue`): every part confirmed together. */
  confirmUnchanged: (() => Promise<{ ok: boolean }>) | null
  requestCode: () => Promise<{ ok: boolean; to?: string }>
  confirmFile: (code: string) => Promise<{ ok: true } | { ok: false; code?: string }>
  /** Where the update goes once sent: `MiseAJourEnvoyee`. */
  sent: string
  /** « Annuler la modification » (#974), while `core` would take it; else null. */
  cancel?: (() => Promise<{ ok: boolean; status?: number }>) | null
  /**
   * Why it no longer cancels, said in place of « Rien à changer finalement ? » before any click
   * (#1003, D1 suite v19 `MiseAJourOuverte`); null when nothing is to say.
   */
  kept?: string | null
  side: ReactNode
  texts: UpdateTexts
  locale: Locale
}

type Phase = { to: string; wrong: number; refused?: 'attempts' | 'expired' } | null

export function Update({
  editFirst,
  change,
  identity,
  editing: block = null,
  rest,
  confirmBlocks,
  confirmUnchanged,
  requestCode,
  confirmFile,
  sent,
  cancel = null,
  kept = null,
  side,
  texts,
  locale,
}: UpdateProps) {
  const router = useRouter()
  const [now, setNow] = useState<string[]>([])
  const [editing, setEditing] = useState<string | null>(
    editFirst && rest.some((c) => c.id === editFirst && c.editor) ? editFirst : null,
  )
  const [failed, setFailed] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>(null)
  const [code, setCode] = useState('')
  const [refusedCode, setRefusedCode] = useState<string | null>(null)
  const [pending, start] = useTransition()

  // Her save of the block she opened it for, in place: its point treated at once (#958), back
  // when a required field is left empty (#974); null before any save on this visit.
  const [savedNow, setSavedNow] = useState<boolean | null>(null)
  const editKind = block?.kind
  useEffect(() => {
    if (!editKind) return
    const saved = (event: Event) => {
      const detail = (event as CustomEvent<{ kind?: unknown; complete?: unknown }>).detail
      if (detail?.kind === editKind) setSavedNow(detail.complete !== false)
    }
    window.addEventListener(BLOCK_SAVED_EVENT, saved)
    return () => window.removeEventListener(BLOCK_SAVED_EVENT, saved)
  }, [editKind])
  const edited = Boolean(block && (savedNow ?? block.done))
  // The rest of an update opened to change a block stays valid: no point, nothing to confirm.
  const settled = Boolean(block && texts.settled)
  const restLeft = settled ? [] : rest.filter((c) => !c.entered && !c.done && !now.includes(c.id))
  const points = [
    ...(block && !edited
      ? [
          {
            id: block.id,
            name: texts.settled
              ? `${block.title}, ${texts.settled.state.toLowerCase()}`
              : block.title,
          },
        ]
      : []),
    ...(identity && !identity.done
      ? [{ id: 'u-identity', name: `${identity.title}, ${texts.state.todo.toLowerCase()}` }]
      : []),
    ...(change && !change.contact.done
      ? [{ id: 'u-contact', name: `${texts.contact}, ${texts.state.todo.toLowerCase()}` }]
      : []),
    ...(change?.tax && !change.tax.done
      ? [{ id: 'u-tax', name: `${texts.taxBlock}, ${texts.state.todo.toLowerCase()}` }]
      : []),
    ...restLeft.map((c) => ({
      id: c.id,
      name: `${c.title}, ${texts.state.confirm.toLowerCase()}`,
    })),
  ]
  const total =
    (block ? 1 : 0) +
    (identity ? 1 : 0) +
    (change ? 1 : 0) +
    (change?.tax ? 1 : 0) +
    (settled ? 0 : rest.filter((c) => !c.entered).length)
  const ready = points.length === 0

  const confirm = (card: RestCard) =>
    start(async () => {
      const result = await confirmBlocks(card.blockIds)
      setFailed(result.ok ? null : texts.restFailed)
      if (result.ok) setNow((ids) => [...ids, card.id])
    })
  const ask = () =>
    start(async () => {
      const result = await requestCode()
      setFailed(result.ok ? null : texts.failed)
      if (result.ok) {
        setCode('')
        setPhase({ to: result.to ?? '', wrong: 0 })
      }
    })
  const send = () =>
    start(async () => {
      const result = await confirmFile(code)
      if (result.ok) {
        cardBack()
        router.push(sent)
        return
      }
      if (result.code === 'attempts' || result.code === 'expired')
        setPhase((p) => p && { ...p, refused: result.code as 'attempts' | 'expired' })
      else if (result.code === 'invalid') {
        setRefusedCode(code)
        const wrong = (phase?.wrong ?? 0) + 1
        setPhase((p) => p && { ...p, wrong, refused: wrong >= 3 ? 'attempts' : undefined })
      } else setFailed(texts.failed)
    })
  // « Tout est exact »: with no piece to drop, the whole file confirmed as it stands, which sends
  // it; with a new piece to drop (`MiseAJourRevue`), the parts left confirmed together.
  const exact = () =>
    start(async () => {
      if (confirmUnchanged) {
        const result = await confirmUnchanged()
        if (result.ok) router.push(sent)
        else setFailed(texts.failed)
        return
      }
      const result = await confirmBlocks(restLeft.flatMap((c) => c.blockIds))
      setFailed(result.ok ? null : texts.restFailed)
      if (result.ok) setNow((ids) => [...ids, ...restLeft.map((c) => c.id)])
    })
  // Every point treated here (`MiseAJourCode`): the bar goes, and the code that signs the sending
  // is sent to her, once. A page already ready when she comes back asks it by « Envoyer la mise à
  // jour », so that a visit alone never sends a code (nor ends the one she has). A block she edits
  // is saved as she types: her save during this visit is no sign she is done, so « Envoyer la mise
  // à jour » asks the code then, whatever is treated after (#958); with no save during the visit,
  // a piece dropped last brings it as above.
  const asked = useRef(ready)
  useEffect(() => {
    if (!ready || phase || asked.current || savedNow !== null) return
    asked.current = true
    ask()
  })
  const remaining = 3 - (phase?.wrong ?? 0)
  // « Fermer »: what was saved in place is read again (the block, now confirmed by her).
  const fold = () => {
    setEditing(null)
    router.refresh()
  }
  const open = rest.find((c) => c.id === editing && c.editor)
  const cut = open ? rest.indexOf(open) + 1 : rest.length
  const item = (card: RestCard) => {
    if (card.entered)
      return (
        <ListItem
          key={card.id}
          icon={card.icon}
          title={
            <>
              <span id={card.id}>{card.title}</span>
              <Badge tone="warning">{card.entered.badge}</Badge>
            </>
          }
          meta={card.meta}
          trail={
            <ButtonLink variant="secondary" size="sm" icon="lock" href={card.entered.href}>
              {card.entered.action}
            </ButtonLink>
          }
        />
      )
    const doneNow = now.includes(card.id)
    const done = settled || card.done || doneNow
    // Changed since an update she opened (#974): « Modifiée », and what changed.
    const changed = card.changedMeta !== undefined && texts.open
    return (
      <ListItem
        key={card.id}
        icon={card.icon}
        title={
          <>
            <span id={card.id}>{card.title}</span>
            {changed ? (
              <Badge tone="info">{texts.open?.changed}</Badge>
            ) : (
              <Badge tone={done ? 'success' : 'warning'}>
                {done ? texts.state.done : texts.state.confirm}
              </Badge>
            )}
          </>
        }
        meta={
          changed ? (
            card.changedMeta
          ) : settled ? (
            card.meta
          ) : done ? (
            <span role={doneNow ? 'status' : undefined}>
              {doneNow ? card.nowText : card.doneText}
            </span>
          ) : (
            card.meta
          )
        }
        trail={
          <span className="iv-hstack" style={{ gap: 8 }}>
            {/* Open in place, the block is being given: nothing to confirm as it stood. */}
            {!done && editing !== card.id && (
              <Button
                variant="secondary"
                size="sm"
                icon="check"
                disabled={pending}
                onClick={() => confirm(card)}
              >
                {texts.confirm}
              </Button>
            )}
            {card.editor ? (
              <Button
                variant="tertiary"
                size="sm"
                aria-expanded={editing === card.id}
                aria-controls={`${card.id}-editor`}
                onClick={() => (editing === card.id ? fold() : setEditing(card.id))}
              >
                {editing === card.id ? texts.close : texts.edit}
              </Button>
            ) : (
              card.edit && (
                <ButtonLink variant="tertiary" size="sm" href={card.edit}>
                  {texts.edit}
                </ButtonLink>
              )
            )}
          </span>
        }
      />
    )
  }

  return (
    // One child of the shell's content: the page, then its action bar at the foot.
    <div className="inv-update">
      <div className="inv-stack inv-gap24">
        <div className="iv-illuhead">
          <IllustrationSlot size="md" />
          <h2>{ready && change ? texts.head.ready : texts.head.title}</h2>
          <p>{texts.head.lead}</p>
        </div>
        <FieldsNote locale={locale} />
        {failed && (
          <StatusBanner tone="error" wide locale={locale}>
            {failed}
          </StatusBanner>
        )}
        {texts.banner && !ready && (
          <StatusBanner
            tone="warning"
            icon={texts.banner.late ? 'lock' : 'calendar'}
            title={texts.banner.title}
            wide
            locale={locale}
          >
            {texts.banner.body}
          </StatusBanner>
        )}
        <div className="iv-pagecols" style={{ ['--pagecols-side' as string]: '300px' }}>
          <div className="iv-pagecols__main">
            <div className="inv-stack inv-gap16">
              {change && <ContactCard change={change} texts={texts} locale={locale} />}
              {change?.tax && (
                <TaxCard tax={change.tax} done={change.tax.done} texts={texts} locale={locale} />
              )}
              {block?.box}
              {identity?.box}
              <section className="inv-stack inv-gap12" aria-labelledby="h-reste">
                <h2 className="iv-t-headline" id="h-reste">
                  {texts.rest}
                </h2>
                {(settled ? texts.settled?.intro : texts.restIntro) && (
                  <p className="iv-t-footnote iv-muted inv-flat">
                    {settled ? texts.settled?.intro : texts.restIntro}
                  </p>
                )}
                {/* A block open in place splits the list: its fields come right under it. */}
                <List>{rest.slice(0, cut).map(item)}</List>
                {open && (
                  <div className="iv-box inv-stack inv-gap16" id={`${open.id}-editor`}>
                    {open.editor}
                  </div>
                )}
                {cut < rest.length && <List>{rest.slice(cut).map(item)}</List>}
                {texts.review && !settled && restLeft.length > 0 && (
                  <div className="iv-confirmbar">
                    <p>
                      <b>{texts.review.all}</b>
                      {texts.review.allBody}
                    </p>
                    <Button variant="secondary" icon="check" busy={pending} onClick={exact}>
                      {texts.review.exact}
                    </Button>
                  </div>
                )}
                {/* The way out, while nothing is sent and `core` would take it (#974). */}
                {cancel && texts.open && !phase && (
                  <CancelUpdate run={cancel} texts={texts.open.cancel} locale={locale} />
                )}
                {/* No longer cancelled: why, at the same place (#1003, D1 suite v19). */}
                {!cancel && kept && !phase && (
                  <p className="iv-note">
                    <Icon name="info" />
                    <span>{kept}</span>
                  </p>
                )}
              </section>
              {phase && (
                <section
                  className="iv-box inv-stack inv-gap12"
                  aria-labelledby="h-code"
                  id="u-code"
                >
                  <h2 className="iv-t-headline" id="h-code">
                    {texts.code.title}
                  </h2>
                  <p className="iv-t-footnote inv-flat">
                    <b>{texts.code.lead}</b> {texts.code.body}
                  </p>
                  <div className="iv-sign__code">
                    {phase.refused && <span className="iv-field__label">{texts.code.label}</span>}
                    {phase.refused === 'attempts' ? (
                      <StatusBanner
                        tone="warning"
                        title={texts.code.attempts.title}
                        wide
                        locale={locale}
                      >
                        {texts.code.attempts.body}
                      </StatusBanner>
                    ) : phase.refused === 'expired' ? (
                      <StatusBanner
                        icon="clock"
                        title={texts.code.expired.title}
                        wide
                        locale={locale}
                      >
                        {texts.code.expired.body}{' '}
                        <TextButton onClick={ask}>{texts.code.resend}</TextButton>
                      </StatusBanner>
                    ) : (
                      <>
                        <OtpField
                          label={texts.code.label}
                          value={code}
                          onChange={setCode}
                          error={
                            phase.wrong > 0
                              ? (remaining === 1
                                  ? texts.code.wrong.one
                                  : texts.code.wrong.other
                                ).replace('{{n}}', String(remaining))
                              : undefined
                          }
                          locale={locale}
                        />
                        <p className="iv-sign__hint">
                          {texts.code.sent.replace('{{to}}', phase.to)}{' '}
                          <TextButton onClick={ask}>{texts.code.resend}</TextButton>
                        </p>
                      </>
                    )}
                  </div>
                  <div>
                    <Button
                      busy={pending}
                      disabled={
                        code.length < 6 || code === refusedCode || phase.refused !== undefined
                      }
                      onClick={send}
                    >
                      {texts.bar.send}
                    </Button>
                  </div>
                </section>
              )}
            </div>
          </div>
          <aside className="iv-pagecols__side">{side}</aside>
        </div>
      </div>
      {/* With the code, the box holds the only action (D1 v228 `MiseAJourCode`). */}
      {!phase && !(ready && pending && asked.current) && (
        <ActionBar
          total={total}
          left={points.length}
          nature="points"
          next={points[0] ? { name: points[0].name, href: `#${points[0].id}` } : undefined}
          // Her change saved (#974): « Votre modification est enregistrée », with no other line.
          hint={settled ? undefined : texts.bar.hint}
          doneSay={settled ? texts.open?.saved : undefined}
          action={{ label: texts.bar.send, onClick: ask, busy: pending }}
          locale={locale}
        />
      )}
    </div>
  )
}

/** The contact block of a change: the proof dropped, read, the address checked and saved. */
function ContactCard({
  change,
  texts,
  locale,
}: {
  change: NonNullable<UpdateProps['change']>
  texts: UpdateTexts
  locale: Locale
}) {
  const router = useRouter()
  const c = change.contact
  const [piece, setPiece] = useState<Piece | null>(null)
  const [reading, setReading] = useState<'idle' | 'typing' | 'reading' | 'read' | 'unread'>('idle')
  const [address, setAddress] = useState<Address>({})
  const [proof, setProof] = useState<{ type?: string; date?: string }>({})
  // #335: what the reading of the proof proposed, and of which piece.
  const proposal = useRef<{ documentId: string; address: Address; proof: typeof proof } | null>(
    null,
  )
  const [checkedNow, setCheckedNow] = useState(false)
  const [error, setError] = useState(false)
  const [pending, start] = useTransition()

  // The proof being read: a reading that comes back for a proof since removed is dropped.
  const readFor = useRef<string | null>(null)
  const filed = (p: Piece) => {
    setPiece(p)
    setReading('reading')
    proposal.current = null
    readFor.current = p.id
    start(async () => {
      const result = await c.read(p.id)
      if (readFor.current !== p.id) return
      if (result.ok && result.reading.read > 0) {
        const r = result.reading
        const read: Address = {
          ...(r.line1 ? { line1: r.line1 } : {}),
          ...(r.line2 ? { line2: r.line2 } : {}),
          ...(r.postalCode ? { postalCode: r.postalCode } : {}),
          ...(r.city ? { city: r.city } : {}),
          ...(r.country ? { country: r.country } : {}),
        }
        const readProof = {
          ...(r.type ? { type: r.type } : {}),
          ...(r.date ? { date: r.date } : {}),
        }
        proposal.current = { documentId: p.id, address: read, proof: readProof }
        setAddress(read)
        setProof(readProof)
        setReading('read')
      } else setReading('unread')
    })
  }
  const save = () =>
    start(async () => {
      if (!piece) return
      const data = {
        ...c.initial,
        address,
        proof: {
          ...(proof.type ? { type: proof.type } : {}),
          ...(proof.date ? { date: proof.date } : {}),
          documentId: piece.id,
          source: 'client_upload',
        },
      }
      // #335: the address and the proof saved as read, nothing changed or added, accept it.
      const read = proposal.current
      const accepted =
        read !== null &&
        read.documentId === piece.id &&
        sameAsRead(address, read.address) &&
        sameAsRead(proof, read.proof)
      const result = await (accepted ? c.save(data, { readingOf: piece.id }) : c.save(data))
      setError(!result.ok)
      if (result.ok) {
        // Accepted once: a save after this one is hers.
        proposal.current = null
        setCheckedNow(true)
        router.refresh()
      }
    })
  const done = c.done
  const rows = c.rows
  const status = done
    ? { tone: 'success' as const, label: texts.state.done }
    : { tone: 'info' as const, label: texts.state.todo }

  return (
    <section className="iv-box iv-confirm" aria-labelledby="c-coord" id="u-contact">
      <div className="iv-box__head">
        <h3 className="iv-box__title" id="c-coord">
          {texts.contact}
        </h3>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      {/* The proof stays shown once dropped, and can be replaced: another is read again. */}
      {!done && (
        <div className="inv-mb16">
          <PieceDrop
            piece={piece}
            send={c.send}
            onFiled={filed}
            onRemove={() => {
              setPiece(null)
              proposal.current = null
              readFor.current = null
              setReading('idle')
            }}
            texts={c.piece}
            kept={false}
            locale={locale}
          />
        </div>
      )}
      {!done && reading === 'reading' && (
        <p className="iv-t-footnote inv-flat" role="status">
          {texts.proofReading}
        </p>
      )}
      {!done && (reading === 'read' || reading === 'unread' || reading === 'typing') && (
        <div className="inv-stack inv-gap16 inv-mb16">
          {reading === 'unread' && (
            <StatusBanner tone="info" wide locale={locale}>
              {texts.proofUnread}
            </StatusBanner>
          )}
          {reading === 'read' && (
            <p className="iv-confirm__by inv-flat">
              <Icon name="document" />
              <span>{texts.homeCheck}</span>
            </p>
          )}
          <AddressFields
            id="u-home"
            value={address}
            onChange={setAddress}
            search={c.search}
            countries={c.countries}
            texts={c.address}
            locale={locale}
          />
          {/* The proof's kind and date, as read or given by her: `core` asks both. */}
          <div className="inv-pair">
            <div className="inv-wide">
              <Combobox
                id="u-proof-type"
                label={c.proofFields.type}
                entries={c.proofTypes}
                value={proof.type ?? null}
                onChange={(type) => setProof((p) => ({ ...p, type: type ?? undefined }))}
                locale={locale}
              />
            </div>
            <DayField
              id="u-proof-date"
              label={c.proofFields.date}
              value={proof.date}
              onDay={(date) => setProof((p) => ({ ...p, date: date ?? undefined }))}
              help={c.proofFields.dateHelp}
              error={c.proofFields.dateError}
              locale={locale}
            />
          </div>
          {error && (
            <StatusBanner tone="error" wide locale={locale}>
              {texts.failed}
            </StatusBanner>
          )}
          <div>
            <Button
              busy={pending}
              disabled={
                !piece ||
                !address.line1 ||
                !address.postalCode ||
                !address.city ||
                !address.country ||
                !proof.type ||
                !proof.date
              }
              onClick={save}
            >
              {texts.homeSave}
            </Button>
          </div>
        </div>
      )}
      <KeyValue
        items={[
          done && rows.home
            ? {
                label: texts.home,
                value: (
                  <>
                    {rows.home}
                    <Mark icon="document" text={texts.homeRead} />
                  </>
                ),
              }
            : {
                label: texts.home,
                value: (
                  <>
                    <span className="iv-muted">{texts.homePending}</span>
                    {rows.replaces && <Mark icon="document" text={rows.replaces} />}
                  </>
                ),
              },
          ...(done && rows.proof
            ? [
                {
                  label: texts.proof,
                  value: (
                    <>
                      {rows.proof}
                      <Mark icon="document" text={texts.proofBy} />
                    </>
                  ),
                },
              ]
            : []),
          {
            label: texts.taxAddress,
            value: (
              <>
                {rows.tax.value}
                <Mark icon="edit" text={rows.tax.mark} />
              </>
            ),
          },
          {
            label: texts.phone,
            value: (
              <>
                {rows.phone.value}
                <Mark icon="edit" text={rows.phone.mark} />
              </>
            ),
          },
        ]}
      />
      {done && checkedNow && (
        <p className="iv-confirm__by inv-flat" role="status">
          <Icon name="check" />
          <span>{texts.checkedNow}</span>
        </p>
      )}
      {/* Before the proof (`MiseAJour`): « Modifier » opens the address in place, typed by her;
          the proof is still asked before it is saved. */}
      {!done && reading === 'idle' && (
        <div className="iv-box__foot">
          <Button variant="secondary" size="sm" onClick={() => setReading('typing')}>
            {texts.edit}
          </Button>
        </div>
      )}
    </section>
  )
}

/** The tax block a new country reopens, certified anew in place (INV-44's fields). */
function TaxCard({
  tax,
  done,
  texts,
  locale,
}: {
  tax: NonNullable<NonNullable<UpdateProps['change']>['tax']>
  done: boolean
  texts: UpdateTexts
  locale: Locale
}) {
  const router = useRouter()
  // Certified, `core` receives the self-certification: the page reads it again.
  const save = async (data: Record<string, unknown>) => {
    const result = await tax.save(data)
    if (result.ok && data.selfCertification === true) router.refresh()
    return result
  }
  return (
    <section className="iv-box iv-confirm inv-stack inv-gap16" aria-labelledby="c-fisc" id="u-tax">
      <div className="iv-box__head">
        <h3 className="iv-box__title" id="c-fisc">
          {texts.taxBlock}
        </h3>
        <Badge tone={done ? 'success' : 'info'}>{done ? texts.state.done : texts.state.todo}</Badge>
      </div>
      {texts.taxOpened && (
        <p className="iv-confirm__by inv-flat">
          <Icon name="info" />
          <span>{texts.taxOpened}</span>
        </p>
      )}
      <TaxStatus
        inline
        tax={{ initial: tax.initial, savedAt: tax.savedAt, save, proposed: tax.proposed }}
        countries={tax.countries}
        texts={tax.texts}
        locale={locale}
      />
    </section>
  )
}
