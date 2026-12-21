'use client'

import type { Locale } from '@1vest/i18n'
import { Button, type ComboEntry, Dialog, FoldCard, StatusBanner } from '@1vest/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PieceCapture } from '@/components/file/phone-code'
import { type Piece, PieceDrop, type PieceTexts } from '@/components/file/piece'
import { useReading } from '@/components/file/reading'
import type { NewField } from '@/lib/entity-people'
import type { CardView } from '@/lib/entity-people-view'
import { fileNewPiece, prepareNewPiece, readNewPiece, withdrawNewPiece } from './actions'
import { PersonForm, type PersonFormTexts } from './person-form'

const TWO_SIDES = ['identity_card', 'residence_permit']

/** The new card's anchor, which « Ajouter une personne » controls (`aria-controls`). */
export const NEW_CARD = 'inv-ep-new'

/** The fields the form shows the reading of; the piece's own (type, number, expiry) go unseen. */
const SHOWN: readonly NewField[] = [
  'civility',
  'lastName',
  'firstNames',
  'birthDate',
  'birthPlace',
  'nationality',
]

export type NewPersonTexts = {
  title: string
  meta: string
  badge: string
  checkOne: string
  checkOther: string
  source: string
  acceptAll: string
  reading: string
  removeFailed: string
  /** « Remplacer la pièce {{name}} », « Retirer la pièce {{name}} ». */
  replaceLabel: string
  removeLabel: string
  /** The roles in the card's head once ticked (« Signataire, contact »), as on the other cards. */
  roles: { legalRep: string; signatory: string; ubo: string; contact: string }
  /** « Carte d'identité, les deux faces, ou passeport, en cours de validité. PDF, … » (9 a). */
  dropHint: string
  /** The kind read, before « bien reçu » on the file's row (9 b): « Passeport · bien reçu ». */
  types: Record<string, string>
  receivedRead: string
  /** « Abandonner cette fiche ? » ((suite) v34 state 1). */
  abandon: {
    title: string
    body: string
    keep: string
    confirm: string
    /** « Abandonner la fiche » failed (v43 4): the dialog stays, a banner at its top. */
    failed: string
    failedBody: string
  }
}

type Draft = {
  name: string
  roles: { representative: boolean; signatory: boolean; owner: boolean; contact: boolean }
  typed: boolean
}

/** The card as the form opens it: nothing given, every part the team's (9 a). */
function blank(texts: NewPersonTexts): CardView {
  return {
    id: 'new',
    name: '',
    meta: texts.meta,
    roles: [],
    rows: [],
    pieceMissing: true,
    answers: 0,
    linkOwed: false,
    files: [],
    can: { provide: true, withdraw: true, edit: true, remove: false, report: false },
    footLine: null,
    inRule: false,
    need: '',
    pieceLabel: '',
    reportLines: [],
    requested: null,
    form: {
      roles: { representative: false, signatory: false, owner: false, contact: false },
      added: true,
      names: { civility: null, lastName: '', firstNames: '' },
      civility: '',
      name: '',
      nameMark: null,
      locked: null,
      birth: { birthDate: null, birthPlace: null, birthCountry: null, nationalities: [] },
      address: null,
      addressLocked: false,
      addressMark: null,
      functionShown: true,
      office: null,
      entityFunction: null,
      publicFunction: null,
      pepMark: null,
      holding: null,
      incomplete: true,
    },
    refused: null,
    replaced: false,
    inReview: false,
  }
}

/**
 * « Ajouter une personne » opened ((suite) v31 `PersonnesFiche` 9 a and 9 b): a card at the top of
 * the list, « Nouvelle personne », « Non enregistrée », the focus on « Ses rôles dans l'entité ».
 * Its piece comes first, in the same gesture: filed on the file for nobody yet, read, it proposes
 * the name and the birth (« 6 lectures à vérifier »). « Annuler » takes the piece back and removes
 * the card; « Enregistrer la fiche » saves the person with it.
 */
export function NewPersonCard({
  id,
  fileId,
  countries,
  nationalities,
  links,
  pieceTexts,
  backTexts,
  capture,
  formTexts,
  texts,
  onClose,
  onCreated,
  locale,
}: {
  id: string
  fileId: string
  countries: readonly ComboEntry[]
  nationalities: readonly ComboEntry[]
  links: readonly ComboEntry[]
  pieceTexts: PieceTexts
  /** « Glissez ici le verso », under the first face of an identity card (as on the other cards). */
  backTexts: PieceTexts
  /** MOB-06: the piece from the phone, filed on the file for nobody yet, as a drop is. */
  capture?: PieceCapture
  formTexts: PersonFormTexts
  texts: NewPersonTexts
  onClose: () => void
  onCreated: (name: string) => void
  locale: Locale
}) {
  const [card] = useState(() => blank(texts))
  const [held, setHeld] = useState<{ front: Piece | null; back: Piece | null }>({
    front: null,
    back: null,
  })
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [abandonFailed, setAbandonFailed] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const onDraft = useCallback((d: Draft) => setDraft(d), [])
  const [asking, setAsking] = useState(false)
  // The field that had the focus, given back by « Continuer la saisie » (v34 state 1).
  const lastField = useRef<string | null>(null)
  const rail = useReading<NewField>(`${fileId}:person:new`, [held.front?.id ?? null])

  // Opened: the focus on its first role (9 a).
  useEffect(() => {
    document.getElementById('inv-ep-new-f-role-rep')?.focus()
  }, [])

  const read = (piece: Piece) =>
    rail.start(piece.id, async () => {
      const answer = await readNewPiece(id, piece.id)
      return answer.ok ? { ok: true, values: answer.values, count: answer.count } : { ok: false }
    })

  /** Taken back: true once `core` has it withdrawn; not, said on the card, never silent. */
  const takeBack = async (piece: Piece, inDialog = false) => {
    rail.drop(piece.id)
    const result = await withdrawNewPiece(id, piece.id).catch(() => ({ ok: false }))
    // From « Abandonner la fiche », said in its dialog, nothing under the card (v43 4).
    if (!result.ok && !inDialog) setFailed(true)
    return result.ok
  }

  const filed = (side: 'front' | 'back') => (piece: Piece) => {
    const before = held[side]
    setFailed(false)
    setHeld((h) => ({ ...h, [side]: piece }))
    // « Remplacer »: the piece before is taken back, what it gave with it.
    if (before) void takeBack(before)
    // The first face is read; the other is filed with it, as the other cards keep it.
    if (side === 'front') read(piece)
  }
  const removed = (side: 'front' | 'back') => async () => {
    const gone = held[side]
    if (!gone || !(await takeBack(gone))) return
    setFailed(false)
    // The first face gone, the other takes its place and is read in turn.
    if (side === 'front' && held.back) read(held.back)
    setHeld((h) => (side === 'front' ? { front: h.back, back: null } : { ...h, back: null }))
  }

  const abandon = async () => {
    // The pieces go with the card: nobody else holds them. Not taken back: the card stays, said.
    setBusy(true)
    setAbandonFailed(false)
    const sides = (['front', 'back'] as const).filter((side) => held[side])
    const done = await Promise.all(sides.map((side) => takeBack(held[side] as Piece, true)))
    setBusy(false)
    // Each piece taken back leaves the card at once: « Abandonner » again retries only the rest;
    // the dialog stays open, its banner at the top (v43 4).
    const left = Object.fromEntries(sides.map((side, i) => [side, done[i] ? null : held[side]]))
    if (done.includes(false)) {
      setHeld((h) => ({ ...h, ...left }))
      return setAbandonFailed(true)
    }
    setAsking(false)
    rail.clear()
    onClose()
  }
  // A card still empty closes at once (v31); anything given asks first (v34 state 1).
  const cancel = () => (held.front || held.back || draft?.typed ? setAsking(true) : abandon())
  const keep = () => {
    setAsking(false)
    setAbandonFailed(false)
    const back = lastField.current
    // By its id: a field a reading wrapped meanwhile is drawn anew.
    setTimeout(() => (back ? document.getElementById(back) : null)?.focus(), 0)
  }

  const readType = rail.readOf('type')
  const kind = readType ? (texts.types[readType] ?? null) : null
  // A card's other face, as the other cards ask it: an identity card or a residence permit.
  const twoSides = !readType || TWO_SIDES.includes(readType)
  const checks = SHOWN.filter((k) => rail.fateOf(k) === 'proposed').length
  const state =
    checks > 0
      ? {
          tone: 'warning' as const,
          label: (checks === 1 ? texts.checkOne : texts.checkOther).replace(
            '{{n}}',
            String(checks),
          ),
        }
      : { tone: 'info' as const, label: texts.badge }

  // Its head says who once named, and the roles ticked (9 b); « Nouvelle personne » before.
  const named = draft?.name ?? ''
  const words = draft
    ? [
        draft.roles.representative && texts.roles.legalRep,
        draft.roles.signatory && texts.roles.signatory,
        draft.roles.owner && texts.roles.ubo,
        draft.roles.contact && texts.roles.contact,
      ].filter((w): w is string => Boolean(w))
    : []
  const said = words.join(', ')
  const meta = said ? said.charAt(0).toLocaleUpperCase(locale) + said.slice(1) : texts.meta

  return (
    <FoldCard
      id={NEW_CARD}
      title={named || texts.title}
      meta={meta}
      lead={{ person: named || '?' }}
      state={state}
      due
      locale={locale}
    >
      <div
        className="inv-stack inv-gap16"
        onFocusCapture={(e) => {
          const el = e.target as HTMLElement
          if (el.id && el.matches('input:not([type="file"]), textarea, [role="combobox"]'))
            lastField.current = el.id
        }}
      >
        <Dialog
          open={asking}
          onClose={keep}
          title={texts.abandon.title}
          // The drawn cross with its title (« Continuer la saisie », Escape and the cross).
          phoneSheet
          role="alertdialog"
          actions={
            <>
              <Button variant="secondary" onClick={keep}>
                {texts.abandon.keep}
              </Button>
              <Button variant="danger" busy={busy} onClick={() => void abandon()}>
                {texts.abandon.confirm}
              </Button>
            </>
          }
          locale={locale}
        >
          {abandonFailed && (
            <StatusBanner tone="error" title={texts.abandon.failed} locale={locale}>
              {texts.abandon.failedBody}
            </StatusBanner>
          )}
          <p>{texts.abandon.body}</p>
        </Dialog>
        {failed && (
          <StatusBanner tone="error" locale={locale}>
            {texts.removeFailed}
          </StatusBanner>
        )}
        <PersonForm
          id={id}
          card={card}
          piece={null}
          pieceHeld={false}
          countries={countries}
          nationalities={nationalities}
          links={links}
          texts={formTexts}
          locale={locale}
          onCancel={cancel}
          onSaved={() => undefined}
          create={{
            reading: rail,
            source: texts.source,
            acceptAll: texts.acceptAll,
            shown: SHOWN,
            documentId: held.front?.id ?? null,
            backDocumentId: held.back?.id ?? null,
            piece: (
              <>
                <PieceDrop
                  piece={held.front}
                  send={{
                    prepare: async (file) => {
                      const ready = await prepareNewPiece(id, file)
                      return ready.ok ? ready : { ok: false }
                    },
                    file: async (piece) => {
                      const done = await fileNewPiece(id, piece)
                      return done.ok ? { ok: true, id: done.id, title: done.name } : { ok: false }
                    },
                    capture,
                  }}
                  onFiled={filed('front')}
                  onMore={filed('back')}
                  onRemove={removed('front')}
                  texts={{ ...pieceTexts, hint: texts.dropHint }}
                  kept={false}
                  handover={false}
                  read={
                    held.front
                      ? {
                          running: rail.status === 'reading',
                          // « Passeport · bien reçu » once its kind is read (9 b).
                          message: kind ? `${kind} · ${texts.receivedRead}` : null,
                          texts: { running: texts.reading },
                        }
                      : undefined
                  }
                  replace={{
                    label: (name) => texts.replaceLabel.replace('{{name}}', name),
                    removeLabel: (name) => texts.removeLabel.replace('{{name}}', name),
                  }}
                  locale={locale}
                />
                {held.front && (held.back || twoSides) && (
                  <PieceDrop
                    piece={held.back}
                    send={{
                      prepare: async (file) => {
                        const ready = await prepareNewPiece(id, file)
                        return ready.ok ? ready : { ok: false }
                      },
                      file: async (piece) => {
                        const done = await fileNewPiece(id, piece)
                        return done.ok ? { ok: true, id: done.id, title: done.name } : { ok: false }
                      },
                    }}
                    onFiled={filed('back')}
                    onRemove={removed('back')}
                    texts={backTexts}
                    kept={false}
                    handover={false}
                    replace={{
                      label: (name) => texts.replaceLabel.replace('{{name}}', name),
                      removeLabel: (name) => texts.removeLabel.replace('{{name}}', name),
                    }}
                    locale={locale}
                  />
                )}
              </>
            ),
            onCreated: (name) => {
              rail.clear()
              onCreated(name)
            },
            onDraft,
          }}
        />
      </div>
    </FoldCard>
  )
}
