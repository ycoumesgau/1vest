'use client'

import type { Locale } from '@1vest/i18n'
import {
  Badge,
  Button,
  ButtonLink,
  Combobox,
  type ComboEntry,
  ContactCard,
  Dialog,
  FoldCard,
  FoldCards,
  Icon,
  KeyValue,
  Mark,
  Note,
  PageColumns,
  PersonNeed,
  PersonRoles,
  PhaseBar,
  type Phases,
  SaveState,
  StatusBanner,
  TextField,
  Toast,
  Toasts,
  WhoActs,
  type WhoActsProps,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { DayField } from '@/components/file/day-field'
import type { PieceCapture } from '@/components/file/phone-code'
import { type Piece, PieceDrop, type PieceTexts } from '@/components/file/piece'
import { hasKeptReading, Proposed, type ReadAnswer, useReading } from '@/components/file/reading'
import { Journey } from '@/components/journey'
import type { SpaceView } from '@/lib/dossier-frame'
import {
  cardAnchor,
  PERSON_FIELDS,
  type PersonField,
  REFUSAL_ANCHOR,
  RULE_BOX,
} from '@/lib/entity-people'
import type { CardView, RuleEdit } from '@/lib/entity-people-view'
import {
  filePersonPiece,
  preparePersonPiece,
  readPersonPiece,
  removePerson,
  restorePerson,
  savePersonPiece,
  sendPeople,
  withdrawPersonPiece,
} from './actions'
import { NEW_CARD, NewPersonCard, type NewPersonTexts } from './new-person'

const ADD_BUTTON = 'inv-ep-add'

import { PersonForm, type PersonFormTexts } from './person-form'
import { RuleDialog, type RuleDialogTexts } from './rule-dialog'
import '../../../../tunnel.css'
import '../dossier.css'

/** What the foot says and does (v269): the cards left, the send, or why the section cannot go. */
export type PeopleBar =
  /** `points`: the rule to review counts with the cards (13 c), « Encore N points à traiter ». */
  | { kind: 'left'; n: number; name: string; href: string; points?: boolean }
  /** `say`: the done state in its own words (« Nouvelle pièce reçue pour … », v32 2 b). */
  | { kind: 'send'; say?: string }
  | { kind: 'say'; say: string }
  /**
   * The item refused (v32 2 b): « 1 élément refusé : … », or its new piece being read; the send
   * locked, « Reprendre plus tard » kept.
   */
  | { kind: 'refused'; reading: boolean }

export type PeopleTexts = Record<
  | 'title'
  | 'back'
  | 'heading'
  | 'list'
  | 'stateReading'
  | 'stateCheckOne'
  | 'stateCheckOther'
  | 'statePiece'
  | 'stateAnswersOne'
  | 'stateLink'
  | 'stateAnswersOther'
  | 'pieceHint'
  | 'replaceLabel'
  | 'removeLabel'
  | 'reading'
  | 'readingRow'
  | 'type'
  | 'number'
  | 'expires'
  | 'birthDate'
  | 'birthPlace'
  | 'nationality'
  | 'readSource'
  | 'acceptAll'
  | 'unread'
  | 'saveFailed'
  | 'removeFailed'
  | 'dateError'
  | 'ruleTitle'
  | 'ruleWho'
  | 'ruleProof'
  | 'note'
  | 'send'
  | 'sendFailed'
  | 'sentToast'
  | 'complete'
  | 'sentBar'
  | 'helpTitle'
  | 'helpBody'
  | 'risk'
  | 'later'
  | 'footBack'
  | 'mobile'
  | 'handoverTitle'
  | 'handoverBody'
  | 'close'
  | 'first'
  | 'stateEditing'
  | 'edit'
  | 'completeCard'
  | 'savedToast'
  | 'stateRefused'
  | 'stateReview'
  | 'readReason'
  | 'replace'
  | 'refusedHint'
  | 'refusedDrop'
  | 'cancel'
  | 'refusedBar'
  | 'refusedReading'
  | 'outAction'
  | 'outTitle'
  | 'outBody'
  | 'outBodyRule'
  | 'outKeep'
  | 'outConfirm'
  | 'outFailed'
  | 'outFailedBody'
  | 'outToast'
  | 'outUndo'
  | 'backToast'
  | 'backFailed'
  | 'backRetry'
  | 'fixedLine'
  | 'ruleReviewTitle'
  | 'ruleReviewAction',
  string
>

/** The refusal atop the cards (v32 1 a, 3 a): error, then information once a piece is new. */
export type PeopleRefusal = {
  tone: 'error' | 'info'
  title: string
  body: string
  /** The refusal itself, which « Lire la raison » reaches; not the review after it (3 b). */
  anchor: boolean
  /** « Écrire à 1vest » under a refusal the team reads without its message (v34 7 a). */
  write?: { label: string; href: string } | null
}

export type Rule = {
  who: string | null
  /** « Règle de signature à revoir » (13 c): who it named, taken off the file; null, nothing. */
  review: string | null
  /** « Saisi par vous » ((suite) v31 14 d). */
  typed: string | null
  proof: {
    text: string
    badge: { tone: Parameters<typeof Badge>[0]['tone']; label: string } | null
    mark: string | null
  } | null
}

/** A text answer's wait before it is saved, while it is typed; a choice is saved at once. */
const TYPING_MS = 800
/** The kinds that have a back (INV-41's `TWO_SIDES`): a passport has one page. */
const TWO_SIDES = ['identity_card', 'residence_permit']
const DAY = /^\d{4}-\d{2}-\d{2}$/

type Values = Partial<Record<PersonField, string>>

/** Every field holds a value `core` takes: a kind it knows, days, the rest not empty. */
const complete = (v: Values, types: readonly ComboEntry[]) =>
  types.some((t) => t.value === v.type) &&
  Boolean(v.number?.trim()) &&
  DAY.test(v.expiresOn ?? '') &&
  DAY.test(v.birthDate ?? '') &&
  Boolean(v.birthPlace?.trim()) &&
  Boolean(v.nationality)

/**
 * Under a card the team added: who added it (13 a, v43 1), then, once 1vest validated their
 * powers, why it is no longer removed here, « Aide et contact » (INV-105) to ask (v43 2).
 */
function AddedLine({ line }: { line: Extract<CardView['footLine'], { kind: 'added' }> }) {
  if (!line.powers) return line.text
  return (
    <>
      {line.text} {line.powers.before}
      <a className="iv-link" href="/profil/aide">
        {line.powers.help}
      </a>
      {line.powers.after}
    </>
  )
}

/**
 * One person's card (D1 v269 `Personnes`, (suite) v29 point 11): its lines, then « Fournir », which
 * puts the drop zone in place of « Il manque la pièce d'identité… »; the piece filed is read, each
 * value proposed on its field with « Accepter », « Tout accepter » under them; all accepted (or
 * typed, when the piece reads nothing), the card is written and takes the values on its lines.
 */
function PersonFold({
  id,
  card,
  fileId,
  openSignal,
  send,
  types,
  nationalities,
  pieceTexts,
  texts,
  form,
  onRemove,
  locale,
}: {
  id: string
  card: CardView
  fileId: string
  /** A link to the item (`#piece-{id}`) opened this card's zone: each new one counts. */
  openSignal: number
  send: { capture?: PieceCapture }
  types: readonly ComboEntry[]
  nationalities: readonly ComboEntry[]
  pieceTexts: { front: PieceTexts; back: PieceTexts }
  texts: PeopleTexts
  /**
   * The card's form ((suite) v31 points 10 and 12), where the team may type: whether it is open
   * here (one card at a time), and how to open, close and say it saved.
   */
  form: {
    shown: boolean
    editing: boolean
    onEdit: () => void
    onClose: () => void
    onSaved: () => void
    countries: readonly ComboEntry[]
    links: readonly ComboEntry[]
    texts: PersonFormTexts
    pieceHint: string
    /** The zone's title in the form, « Glissez ici la pièce d'identité » (10 b). */
    pieceDrop: string
  } | null
  /** « Retirer cette personne » (point 13): a card the team added, while it may be typed on. */
  onRemove?: () => void
  locale: Locale
}) {
  const router = useRouter()
  const [held, setHeld] = useState<{ front: Piece | null; back: Piece | null }>(() => ({
    front: card.files[0] ?? null,
    back: card.files[1] ?? null,
  }))
  const [zone, setZone] = useState(card.files.length > 0)
  const [values, setValues] = useState<Values>({})
  const [failed, setFailed] = useState<'save' | 'remove' | null>(null)
  const [saving, startSave] = useTransition()
  const store = `${fileId}:person:${card.id}`
  const rail = useReading<PersonField>(store, [held.front?.id ?? null, held.back?.id ?? null])
  const latest = useRef(values)
  latest.current = values
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const focusZone = useRef(false)
  const need = useRef<HTMLDivElement>(null)
  const focusNeed = useRef(false)

  const read = (piece: Piece, fresh: boolean) => {
    const run = async (): Promise<ReadAnswer<PersonField>> => {
      const answer = await readPersonPiece(id, card.id, piece.id)
      if (!answer.ok) return { ok: false }
      // What the piece gave goes on its empty fields; a value typed stays.
      setValues((v) => {
        const next = { ...v }
        for (const [k, value] of Object.entries(answer.values) as [PersonField, string][])
          if (!next[k]) next[k] = value
        return next
      })
      return { ok: true, values: answer.values, count: answer.count }
    }
    rail.start(piece.id, run, fresh)
  }

  // A piece filed before this page (the phone, another tab), not read in this tab: read now.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, as the card opens
  useEffect(() => {
    if (!held.front || !card.can.withdraw || hasKeptReading(store)) return
    read(held.front, true)
    if (held.back) read(held.back, false)
  }, [])

  // « Fournir », or a link to the item: the zone in place, the focus on « Choisir un fichier ».
  useEffect(() => {
    if (openSignal === 0 || !card.can.provide) return
    focusZone.current = true
    setZone(true)
  }, [openSignal, card.can.provide])
  useEffect(() => {
    // « Annuler » (v32 1 c): the zone closed, the focus back on « Remplacer ».
    if (!zone && focusNeed.current) {
      focusNeed.current = false
      need.current?.querySelector<HTMLButtonElement>('button')?.focus()
    }
    if (!zone || !focusZone.current) return
    focusZone.current = false
    box.current?.scrollIntoView({ block: 'start' })
    box.current
      ?.querySelector<HTMLButtonElement>('.iv-drop__actions button, .iv-drop button')
      ?.focus()
  })
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const save = () => {
    timer.current = null
    const front = held.front
    if (!front) return
    startSave(async () => {
      const result = await savePersonPiece(id, card.id, {
        ...latest.current,
        documentId: front.id,
        ...(held.back ? { backDocumentId: held.back.id } : {}),
      }).catch(() => ({ ok: false as const, status: 500 }))
      if (!result.ok) return setFailed('save')
      setFailed(null)
      rail.clear()
      router.refresh()
    })
  }
  // Written once nothing is left to accept and every field holds a value `core` takes.
  const settle = (next: Values, wait: number) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (!held.front || !complete(next, types)) return
    timer.current = setTimeout(save, wait)
  }
  const pendingNow = PERSON_FIELDS.some((k) => rail.fateOf(k) === 'proposed')
  // biome-ignore lint/correctness/useExhaustiveDependencies: on each acceptance, at once
  useEffect(() => {
    if (rail.status === 'read' && !pendingNow) settle(latest.current, 0)
  }, [pendingNow, rail.status])

  const set = (k: PersonField, value: string | undefined, wait = 0) => {
    rail.typed(k)
    const next = { ...latest.current, [k]: value ?? '' }
    latest.current = next
    setValues(next)
    if (!PERSON_FIELDS.some((f) => f !== k && rail.fateOf(f) === 'proposed')) settle(next, wait)
  }

  const filed = (side: 'front' | 'back') => (piece: Piece) => {
    const before = held[side]
    setFailed(null)
    setHeld((h) => ({ ...h, [side]: piece }))
    if (before) {
      // « Remplacer »: the file before is taken back, what it gave with it.
      rail.drop(before.id)
      // Not taken back (in review meanwhile, or the network): said, never silent.
      void withdrawPersonPiece(id, card.id, before.id)
        .then((r) => {
          if (!r.ok) setFailed('remove')
        })
        .catch(() => setFailed('remove'))
    }
    read(piece, side === 'front')
  }
  const removed = (side: 'front' | 'back') => async () => {
    const gone = held[side]
    if (!gone) return
    const result = await withdrawPersonPiece(id, card.id, gone.id).catch(() => ({ ok: false }))
    if (!result.ok) return setFailed('remove')
    setFailed(null)
    rail.drop(gone.id)
    setHeld((h) => (side === 'front' ? { front: h.back, back: null } : { ...h, back: null }))
    router.refresh()
  }

  // The card's badge (frames 11 a to d): what the reading asks, else what the card waits for.
  const checks = PERSON_FIELDS.filter((k) => rail.fateOf(k) === 'proposed').length
  const done = card.rows.length > 0 && !card.pieceMissing && card.answers === 0
  const editing = Boolean(form?.editing)
  // In its form, the card counts its piece among what remains (« 4 réponses à donner », 10 b).
  const answers = card.answers + (editing && card.pieceMissing ? 1 : 0)
  const checking = {
    tone: 'warning' as const,
    label: (checks === 1 ? texts.stateCheckOne : texts.stateCheckOther).replace(
      '{{n}}',
      String(checks),
    ),
  }
  const state =
    // A refused piece (v32 1 a), until its new one is read and written (1 c: 11 b and 11 c).
    card.inReview && !editing
      ? { tone: 'info' as const, label: texts.stateReview }
      : card.refused && !editing
        ? rail.status === 'reading'
          ? { tone: 'info' as const, label: texts.stateReading }
          : checks > 0
            ? checking
            : { tone: 'error' as const, label: texts.stateRefused }
        : card.requested && !editing
          ? { tone: 'warning' as const, label: texts.statePiece }
          : done && editing
            ? { tone: 'info' as const, label: texts.stateEditing }
            : done
              ? card.linkOwed
                ? { tone: 'warning' as const, label: texts.stateLink }
                : ('done' as const)
              : rail.status === 'reading'
                ? { tone: 'info' as const, label: texts.stateReading }
                : checks > 0
                  ? checking
                  : card.pieceMissing && !editing
                    ? { tone: 'warning' as const, label: texts.statePiece }
                    : {
                        tone: 'warning' as const,
                        label: (answers === 1
                          ? texts.stateAnswersOne
                          : texts.stateAnswersOther
                        ).replace('{{n}}', String(answers)),
                      }

  const typed = rail.status === 'unread' || rail.status === 'typing'
  const fieldsShown = held.front !== null && (rail.status !== 'idle' || typed)
  const twoSides = !values.type || TWO_SIDES.includes(values.type)
  const replace = {
    label: (name: string) => texts.replaceLabel.replace('{{name}}', name),
    removeLabel: (name: string) => texts.removeLabel.replace('{{name}}', name),
  }
  const rowRead = (piece: Piece | null) =>
    piece
      ? {
          running: rail.status === 'reading' && rail.countOf(piece.id) === null,
          message: null,
          texts: { running: texts.readingRow },
        }
      : undefined
  const dayKey = (k: PersonField) => `${card.id}-${k}-${rail.readOf(k) ?? ''}`
  const labelOf = (entries: readonly ComboEntry[]) => (v: string) =>
    String(entries.find((e) => e.value === v)?.label ?? v)
  const day = (v: string) => v.split('-').reverse().join('/')
  const proposed = (k: PersonField, field: React.ReactNode, shown?: (v: string) => string) =>
    rail.read || typed ? (
      <Proposed
        field={k}
        reading={rail}
        shown={shown}
        filled={Boolean(values[k])}
        source={texts.readSource}
        onAccept={() => rail.accept(k)}
        onUndo={() => rail.undo(k)}
        locale={locale}
      >
        {field}
      </Proposed>
    ) : (
      field
    )
  const f = (k: PersonField) => `inv-ep-${card.id}-${k}`

  const fields = rail.waiting ? (
    <div role="status" className="inv-pair inv-reading-wait">
      <span className="iv-sr">{texts.reading}</span>
      {[40, 30, 55, 45].map((width) => (
        <div key={width} className="inv-stack inv-gap8" aria-hidden="true">
          <span className="iv-skeleton inv-reading-wait__label" style={{ width: `${width}%` }} />
          <span className="iv-skeleton inv-reading-wait__input" />
        </div>
      ))}
    </div>
  ) : (
    <>
      {rail.status === 'unread' && <Note>{texts.unread}</Note>}
      <div className="inv-pair">
        {proposed(
          'type',
          <Combobox
            id={f('type')}
            label={texts.type}
            entries={types}
            value={values.type || null}
            onChange={(value) => set('type', value ?? undefined)}
            locale={locale}
          />,
          labelOf(types),
        )}
        {proposed(
          'number',
          <TextField
            id={f('number')}
            label={texts.number}
            value={values.number ?? ''}
            autoComplete="off"
            spellCheck={false}
            maxLength={40}
            onChange={(event) => set('number', event.currentTarget.value, TYPING_MS)}
            locale={locale}
          />,
        )}
        {proposed(
          'expiresOn',
          <DayField
            key={dayKey('expiresOn')}
            id={f('expiresOn')}
            label={texts.expires}
            value={values.expiresOn || undefined}
            onDay={(d) => set('expiresOn', d, TYPING_MS)}
            error={texts.dateError}
            locale={locale}
          />,
          day,
        )}
        {proposed(
          'birthDate',
          <DayField
            key={dayKey('birthDate')}
            id={f('birthDate')}
            label={texts.birthDate}
            value={values.birthDate || undefined}
            onDay={(d) => set('birthDate', d, TYPING_MS)}
            error={texts.dateError}
            locale={locale}
          />,
          day,
        )}
        {proposed(
          'birthPlace',
          <TextField
            id={f('birthPlace')}
            label={texts.birthPlace}
            value={values.birthPlace ?? ''}
            maxLength={100}
            onChange={(event) => set('birthPlace', event.currentTarget.value, TYPING_MS)}
            locale={locale}
          />,
        )}
        {proposed(
          'nationality',
          <Combobox
            id={f('nationality')}
            label={texts.nationality}
            entries={nationalities}
            first={['FR']}
            value={values.nationality || null}
            onChange={(value) => set('nationality', value ?? undefined)}
            locale={locale}
          />,
          labelOf(nationalities),
        )}
      </div>
      {checks > 0 && (
        <div>
          <Button
            variant="secondary"
            size="sm"
            icon="check"
            onClick={() => {
              for (const k of PERSON_FIELDS) if (rail.fateOf(k) === 'proposed') rail.accept(k)
            }}
          >
            {texts.acceptAll}
          </Button>
        </div>
      )}
    </>
  )

  const actions = card.can.provide || card.can.withdraw
  // The piece's drop zone and its reading, on the card (« Fournir ») or in its form (10 b); a
  // refused piece's, « Nouvelle pièce d'identité de … » (v32 1 c).
  const refused = card.refused
  const drop = (inForm: boolean) => (
    <div className="inv-stack inv-gap8" ref={box} aria-busy={saving || undefined}>
      {!inForm && (
        <p className="iv-field__label inv-flat">{refused ? refused.title : card.pieceLabel}</p>
      )}
      {!inForm && (
        <p className="iv-t-footnote iv-muted inv-flat">
          {refused ? texts.refusedHint : texts.pieceHint}
        </p>
      )}
      <PieceDrop
        piece={held.front}
        send={{
          prepare: async (file) => {
            const ready = await preparePersonPiece(id, card.id, file)
            return ready.ok ? ready : { ok: false }
          },
          file: async (piece) => {
            const done = await filePersonPiece(id, card.id, piece)
            return done.ok ? { ok: true, id: done.id, title: done.name } : { ok: false }
          },
          capture: send.capture,
        }}
        onFiled={filed('front')}
        onMore={filed('back')}
        onRemove={removed('front')}
        texts={
          inForm && form
            ? { ...pieceTexts.front, hint: form.pieceHint, drop: form.pieceDrop }
            : refused
              ? { ...pieceTexts.front, drop: texts.refusedDrop }
              : pieceTexts.front
        }
        kept={false}
        handover={false}
        read={rowRead(held.front)}
        replace={replace}
        locale={locale}
      />
      {held.front && (held.back || twoSides) && (
        <PieceDrop
          piece={held.back}
          send={{
            prepare: async (file) => {
              const ready = await preparePersonPiece(id, card.id, file)
              return ready.ok ? ready : { ok: false }
            },
            file: async (piece) => {
              const done = await filePersonPiece(id, card.id, piece)
              return done.ok ? { ok: true, id: done.id, title: done.name } : { ok: false }
            },
          }}
          onFiled={filed('back')}
          onRemove={removed('back')}
          texts={pieceTexts.back}
          kept={false}
          handover={false}
          read={rowRead(held.back)}
          replace={replace}
          locale={locale}
        />
      )}
      {fieldsShown && fields}
      {!inForm && refused && !held.front && (
        <div>
          <Button
            variant="tertiary"
            size="sm"
            onClick={() => {
              focusNeed.current = true
              setZone(false)
            }}
          >
            {texts.cancel}
          </Button>
        </div>
      )}
    </div>
  )
  const banner = failed && (
    <StatusBanner tone="error" locale={locale}>
      {failed === 'save' ? texts.saveFailed : texts.removeFailed}
    </StatusBanner>
  )
  return (
    <FoldCard
      id={cardAnchor(card.id)}
      title={card.name}
      meta={card.meta}
      lead={{ person: card.name }}
      state={state}
      // A piece 1vest asked after a report is owed (v33 2 a); the card's answers stay whole.
      due={!done || editing || Boolean(card.refused) || Boolean(card.requested)}
      foot={
        form?.shown && !editing ? (
          <>
            {/* « Compléter la fiche » on a card that owes a part, « Modifier » on a whole one. */}
            <Button variant="secondary" size="sm" onClick={form.onEdit}>
              {done ? texts.edit : texts.completeCard}
            </Button>
            {onRemove && (
              <Button
                variant="tertiary"
                size="sm"
                icon="delete"
                aria-haspopup="dialog"
                onClick={onRemove}
              >
                {texts.outAction}
              </Button>
            )}
          </>
        ) : undefined
      }
      // Under the foot (13 a): who added the card, or why it is not removed here; to a member
      // who only reads the file, who added it (v43 1 b).
      footNote={
        editing || !card.footLine
          ? undefined
          : card.footLine.kind === 'added'
            ? (form?.shown || !form) && <AddedLine line={card.footLine} />
            : form?.shown
              ? texts.fixedLine
              : undefined
      }
      locale={locale}
    >
      {form && editing ? (
        <div className="inv-stack inv-gap16">
          {banner}
          <PersonForm
            id={id}
            card={card}
            piece={card.pieceMissing && card.can.provide ? drop(true) : null}
            pieceHeld={held.front !== null}
            countries={form.countries}
            nationalities={nationalities}
            links={form.links}
            texts={form.texts}
            locale={locale}
            onCancel={form.onClose}
            onSaved={() => {
              form.onSaved()
              router.refresh()
            }}
          />
        </div>
      ) : (
        <div className="inv-stack inv-gap16">
          {card.roles.length > 0 && <PersonRoles roles={card.roles} locale={locale} />}
          <KeyValue
            stacked
            items={card.rows.map((r) => ({
              key: r.key,
              label: r.label,
              value: (
                <>
                  {r.muted ? <span className="iv-muted">{r.value}</span> : r.value}
                  {r.badge && <Badge tone={r.badge.tone}>{r.badge.label}</Badge>}
                  {r.mark && <Mark icon={r.mark.icon} text={r.mark.text} />}
                  {r.marks?.map((m) => (
                    <Mark key={m.text} icon={m.icon} text={m.text} />
                  ))}
                </>
              ),
            }))}
          />
          {card.reportLines.map((l) => (
            <p key={l.id} className="iv-note">
              <Icon name={l.icon} />
              <span>
                <b>{l.strong}</b> {l.text}
              </span>
            </p>
          ))}
          {banner}
          {card.requested &&
            !zone &&
            (card.can.provide ? (
              <PersonNeed
                onAction={() => {
                  focusZone.current = true
                  setZone(true)
                }}
                locale={locale}
              >
                {card.requested}
              </PersonNeed>
            ) : (
              // Not the reader's to give here: the sentence alone, the request is in the file.
              <p className="iv-note">
                <Icon name="document" />
                <span>{card.requested}</span>
              </p>
            ))}
          {actions && !zone && card.pieceMissing && !card.requested && card.can.provide && (
            <PersonNeed
              onAction={() => {
                focusZone.current = true
                setZone(true)
              }}
              locale={locale}
            >
              {card.need}
            </PersonNeed>
          )}
          {refused && !zone && card.can.provide && (
            <div ref={need}>
              <PersonNeed
                replace={{ label: texts.replace, expanded: false }}
                onAction={() => {
                  focusZone.current = true
                  setZone(true)
                }}
                locale={locale}
              >
                {refused.need}
                {refused.reason && (
                  <>
                    {' '}
                    <a className="iv-link" href={`#${REFUSAL_ANCHOR}`}>
                      {texts.readReason}
                    </a>
                  </>
                )}
              </PersonNeed>
            </div>
          )}
          {actions && zone && drop(false)}
        </div>
      )}
    </FoldCard>
  )
}

/**
 * INV-64 « Personnes » (investor PRD 10, D1 v269 `Personnes`; (suite) v29 points 11 and 15): the
 * entity's people, one card each, the incomplete first; the signature rule beside them; the bar
 * counts the cards left (« Encore 1 fiche à compléter · Suivant : Bastien Montclar »), then
 * « Envoyer pour revue ». « Compléter la fiche » and « Modifier » open the person's form in its
 * card ((suite) v31 `PersonnesFiche`, `PersonnesEtatsOuverts`), one card at a time, while the
 * section is open to the holder. « Ajouter une personne », « Demander à la personne » and
 * « Signaler une erreur » come in a later lot and are not shown.
 */
export function PeopleStep({
  id,
  dossier,
  fileId,
  itemId,
  phases,
  at,
  who,
  first,
  cards,
  captures,
  rule,
  ruleEdit,
  ruleTexts,
  mode,
  note,
  saved,
  sentBanner,
  refusal,
  bar,
  types,
  nationalities,
  pieceTexts,
  contact,
  texts,
  editable,
  formTexts,
  countries,
  links,
  formPieceHint,
  formPieceDrop,
  add,
  locale,
  space = null,
}: {
  id: string
  dossier: string
  fileId: string
  /** The item « Pièces d'identité des personnes »: `#piece-{itemId}` opens the first card owed. */
  itemId: string | null
  /** The order's phases; none outside an order (INV-71 « Entités », #1176). */
  phases: Phases | null
  at: number
  who: Omit<WhoActsProps, 'band' | 'locale' | 'link' | 'linkAs'> | null
  first: string | null
  cards: CardView[]
  /** MOB-06 per person, for a card that may take its piece. */
  captures: Record<string, PieceCapture>
  rule: Rule
  /** « Modifier » on the rule's box ((suite) v31 point 14): null, no gesture. */
  ruleEdit: RuleEdit | null
  ruleTexts: RuleDialogTexts & { edit: string }
  mode: 'fill' | 'reader' | 'sent'
  /** « Enregistré à 15:21 » (v269), in fill mode only. */
  saved: string | null
  note: string | null
  sentBanner: { title: string; body: string } | null
  /** The item refused by 1vest, its banner under the heading (v32 1 a, 3 a). */
  refusal: PeopleRefusal | null
  bar: PeopleBar
  types: readonly ComboEntry[]
  nationalities: readonly ComboEntry[]
  pieceTexts: { front: PieceTexts; back: PieceTexts }
  contact?: Parameters<typeof ContactCard>[0]['contact']
  texts: PeopleTexts
  /** The team may open a card's form: its section is open to it ((suite) v31; v32 3 b). */
  editable: boolean
  formTexts: PersonFormTexts
  countries: readonly ComboEntry[]
  links: readonly ComboEntry[]
  formPieceHint: string
  formPieceDrop: string
  /** « Ajouter une personne » ((suite) v31 point 9): null, no gesture. */
  add: { label: string; texts: NewPersonTexts; capture?: PieceCapture } | null
  locale: Locale
  /** Outside an order (#1176): the space's head, where a send lands, the update's way back. */
  space?: SpaceView | null
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // Closed or abandoned: the focus back on « Ajouter une personne » (v34 state 1), once the card
  // and its dialog are gone (after the layer gave its own focus back, in the same commit).
  const backToAdd = useRef(false)
  useEffect(() => {
    if (adding || !backToAdd.current) return
    backToAdd.current = false
    document.getElementById(ADD_BUTTON)?.focus()
  }, [adding])
  // « Modifier » the rule: each opening starts from the rule as it stands (a new key).
  const [ruleOpen, setRuleOpen] = useState<{ open: boolean; n: number }>({ open: false, n: 0 })
  const [savedName, setSavedName] = useState<string | null>(null)
  // « Retirer cette personne » (13 b): the card asked about; then the toast with « Annuler » (13 c)
  // and, once put back, the short one (v34 state 3). Taken off, the card leaves the list at once.
  const [out, setOut] = useState<CardView | null>(null)
  const [outBusy, setOutBusy] = useState(false)
  const [outFailed, setOutFailed] = useState(false)
  const [gone, setGone] = useState<{ id: string; name: string } | null>(null)
  const [hidden, setHidden] = useState<readonly string[]>([])
  const [back, setBack] = useState<string | null>(null)
  const [backFailed, setBackFailed] = useState(false)
  // Where the focus goes once the page shows it: « Ajouter une personne », or the card put back
  // (its `summary`, which opens it).
  const focusTo = useRef<{ add: true } | { card: string } | null>(null)
  useEffect(() => {
    const to = focusTo.current
    if (!to) return
    const target =
      'add' in to
        ? document.getElementById(ADD_BUTTON)
        : document.querySelector<HTMLElement>(`[id="${cardAnchor(to.card)}"] summary`)
    if (!target) return
    focusTo.current = null
    target.focus()
  })
  const [opened, setOpened] = useState<{ card: string | null; n: number }>({ card: null, n: 0 })
  const [sentNow, setSentNow] = useState(false)
  const [toast, setToast] = useState(false)
  const [sendFailed, setSendFailed] = useState(false)
  const [sending, startSend] = useTransition()
  const router = useRouter()

  // `#piece-{item}` (from INV-61, or « Voir la première »): the first card owed opens its zone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: as the page opens, then on each link
  useEffect(() => {
    const fromHash = () => {
      if (!itemId) return
      if (decodeURIComponent(window.location.hash.slice(1)) !== `piece-${itemId}`) return
      const owed = cards.find((c) => c.pieceMissing && c.can.provide)
      if (owed) setOpened((o) => ({ card: owed.id, n: o.n + 1 }))
    }
    fromHash()
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [])

  const takeOff = async () => {
    if (!out) return
    setOutBusy(true)
    setOutFailed(false)
    const result = await removePerson(id, out.id).catch(() => ({ ok: false }) as const)
    setOutBusy(false)
    // Kept meanwhile (a validation landed, v45): the read says why on the card, not a retry.
    if (!result.ok && 'status' in result && result.status === 409) {
      setOut(null)
      return router.refresh()
    }
    if (!result.ok) return setOutFailed(true)
    setHidden((h) => [...h, out.id])
    setBack(null)
    setBackFailed(false)
    setGone({ id: out.id, name: out.name })
    focusTo.current = { add: true }
    setOut(null)
    router.refresh()
  }
  const putBack = async () => {
    if (!gone) return
    setBackFailed(false)
    const result = await restorePerson(id, gone.id).catch(() => ({ ok: false }) as const)
    if (!result.ok) return setBackFailed(true)
    setHidden((h) => h.filter((c) => c !== gone.id))
    focusTo.current = { card: gone.id }
    setBack(gone.name)
    setGone(null)
    router.refresh()
  }

  const send = () =>
    startSend(async () => {
      setSendFailed(false)
      const result = await sendPeople(id).catch(() => ({ ok: false }))
      if (!result.ok) return setSendFailed(true)
      // Outside an order: back to INV-61, its toast saying what left (v61 3 c).
      if (space?.sent) return router.push(`${space.sent}people`)
      setSentNow(true)
      setToast(true)
      router.refresh()
    })

  const main = (
    <div className="inv-stack inv-gap16">
      {sentBanner && (
        <StatusBanner tone="info" title={sentBanner.title} locale={locale}>
          {sentBanner.body}
        </StatusBanner>
      )}
      {note && <Note>{note}</Note>}
      {add && editable ? (
        <div className="iv-hstack inv-ep-head">
          <h2 className="iv-t-title-3 inv-flat">{texts.heading}</h2>
          {/* One card in its form at a time: not while another card is changed. */}
          {editing === null && (
            <Button
              id={ADD_BUTTON}
              variant="secondary"
              size="sm"
              icon="add"
              aria-expanded={adding}
              aria-controls={adding ? NEW_CARD : undefined}
              onClick={() => {
                setSavedName(null)
                if (adding) document.getElementById('inv-ep-new-f-role-rep')?.focus()
                else setAdding(true)
              }}
            >
              {add.label}
            </Button>
          )}
        </div>
      ) : (
        <h2 className="iv-t-title-3 inv-flat">{texts.heading}</h2>
      )}
      {refusal && (
        <div id={refusal.anchor ? REFUSAL_ANCHOR : undefined}>
          <StatusBanner
            tone={refusal.tone}
            title={refusal.title}
            actions={
              refusal.write ? (
                <ButtonLink
                  variant="secondary"
                  size="sm"
                  icon="mail"
                  href={refusal.write.href}
                  as={NextLink}
                >
                  {refusal.write.label}
                </ButtonLink>
              ) : undefined
            }
            role="note"
            // The column's width, as v32 draws it (`max-width: none`).
            wide
            locale={locale}
          >
            {refusal.body}
          </StatusBanner>
        </div>
      )}
      <FoldCards label={texts.list}>
        {add && editable && adding && (
          <NewPersonCard
            id={id}
            fileId={fileId}
            countries={countries}
            nationalities={nationalities}
            links={links}
            pieceTexts={{ ...pieceTexts.front, hint: formPieceHint, drop: formPieceDrop }}
            backTexts={pieceTexts.back}
            capture={add.capture}
            formTexts={formTexts}
            texts={add.texts}
            onClose={() => {
              backToAdd.current = true
              setAdding(false)
            }}
            onCreated={(name) => {
              setAdding(false)
              setSavedName(name)
              router.refresh()
            }}
            locale={locale}
          />
        )}
        {cards
          .filter((card) => !hidden.includes(card.id))
          .map((card) => (
            <PersonFold
              key={card.id}
              id={id}
              card={card}
              fileId={fileId}
              openSignal={opened.card === card.id ? opened.n : 0}
              send={{ capture: captures[card.id] }}
              types={types}
              nationalities={nationalities}
              pieceTexts={pieceTexts}
              texts={texts}
              form={
                editable && card.can.edit
                  ? {
                      // One card in its form at a time (point 9), the new one included.
                      shown: editing === null && !adding,
                      editing: editing === card.id,
                      onEdit: () => {
                        setSavedName(null)
                        setEditing(card.id)
                      },
                      onClose: () => setEditing(null),
                      onSaved: () => {
                        setEditing(null)
                        setSavedName(card.name)
                      },
                      countries,
                      links,
                      texts: formTexts,
                      pieceHint: formPieceHint,
                      pieceDrop: formPieceDrop,
                    }
                  : null
              }
              onRemove={
                editable && card.can.remove
                  ? () => {
                      setOutFailed(false)
                      setOut(card)
                    }
                  : undefined
              }
              locale={locale}
            />
          ))}
        <Dialog
          open={out !== null}
          onClose={() => setOut(null)}
          title={texts.outTitle.replace('{{name}}', out?.name ?? '')}
          // The drawn cross with its title (13 b): « Garder la fiche », Escape and the cross.
          phoneSheet
          actions={
            <>
              <Button variant="secondary" onClick={() => setOut(null)}>
                {texts.outKeep}
              </Button>
              <Button busy={outBusy} onClick={() => void takeOff()}>
                {texts.outConfirm}
              </Button>
            </>
          }
          locale={locale}
        >
          {/* At the dialog's top, both buttons kept: « Retirer » retries (v43 3 a). */}
          {outFailed && (
            <StatusBanner tone="error" title={texts.outFailed} locale={locale}>
              {texts.outFailedBody}
            </StatusBanner>
          )}
          <p>
            {texts.outBody}
            {out?.inRule && <> {texts.outBodyRule}</>}
          </p>
        </Dialog>
      </FoldCards>
    </div>
  )

  const side = (
    <>
      {(rule.who || rule.proof || rule.review) && (
        <section id={RULE_BOX} className="iv-box inv-stack inv-gap12" aria-labelledby="ep-h-rule">
          <h2 className="iv-box__title" id="ep-h-rule">
            {texts.ruleTitle}
          </h2>
          {rule.review && (
            // The rule is never changed in silence (13 c): « Revoir la règle » opens 14.
            <StatusBanner
              tone="warning"
              title={texts.ruleReviewTitle}
              actions={
                ruleEdit ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-haspopup="dialog"
                    onClick={() => setRuleOpen((r) => ({ open: true, n: r.n + 1 }))}
                  >
                    {texts.ruleReviewAction}
                  </Button>
                ) : undefined
              }
              locale={locale}
            >
              {rule.review}
            </StatusBanner>
          )}
          <KeyValue
            stacked
            items={[
              ...(rule.who
                ? [
                    {
                      key: 'who',
                      label: texts.ruleWho,
                      value: (
                        <>
                          {rule.who}
                          {rule.typed && <Mark icon="edit" text={rule.typed} />}
                        </>
                      ),
                    },
                  ]
                : []),
              ...(rule.proof
                ? [
                    {
                      key: 'proof',
                      label: texts.ruleProof,
                      value: (
                        <>
                          {rule.proof.text}
                          {rule.proof.badge && (
                            <Badge tone={rule.proof.badge.tone}>{rule.proof.badge.label}</Badge>
                          )}
                          {rule.proof.mark && <Mark icon="document" text={rule.proof.mark} />}
                        </>
                      ),
                    },
                  ]
                : []),
            ]}
          />
          {ruleEdit && (
            <div className="iv-box__foot">
              <Button
                variant="secondary"
                size="sm"
                aria-haspopup="dialog"
                onClick={() => setRuleOpen((r) => ({ open: true, n: r.n + 1 }))}
              >
                {ruleTexts.edit}
              </Button>
            </div>
          )}
        </section>
      )}
      {ruleEdit && (
        <RuleDialog
          key={ruleOpen.n}
          id={id}
          edit={ruleEdit}
          open={ruleOpen.open}
          onClose={() => setRuleOpen((r) => ({ ...r, open: false }))}
          texts={ruleTexts}
          locale={locale}
        />
      )}
      <Note>{texts.note}</Note>
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="ep-h-help">
        <h2 className="iv-t-headline" id="ep-h-help">
          {texts.helpTitle}
        </h2>
        <p className="iv-t-footnote">{texts.helpBody}</p>
        <ContactCard contact={contact} plain locale={locale} />
      </section>
    </>
  )

  // No bar to a reader, nor on a file gone whole with nothing to send (v29 points 2 and 3).
  const bare = mode === 'reader' || (mode === 'sent' && bar.kind !== 'send' && !sentNow)
  return (
    <Journey
      space={space}
      fields="required"
      phases={
        <>
          {phases && <PhaseBar phases={phases} at={at} linkAs={NextLink} locale={locale} />}
          {who && (
            <WhoActs
              {...who}
              band
              link={who.who === 'me' && first ? { label: texts.first, href: first } : undefined}
              {...(first?.startsWith('#') ? {} : { linkAs: NextLink })}
              locale={locale}
            />
          )}
        </>
      }
      back={
        <NextLink className="iv-link iv-link--back" href={dossier}>
          <Icon name="chevron-left" />
          {texts.back}
        </NextLink>
      }
      title={texts.title}
      save={saved ? <SaveState state="saved" time={saved} locale={locale} /> : undefined}
      left={
        bare
          ? undefined
          : sentNow
            ? { left: 0, nature: 'cards', doneSay: texts.sentBar }
            : bar.kind === 'send'
              ? { left: 0, nature: 'cards', doneSay: bar.say ?? texts.complete }
              : bar.kind === 'left'
                ? {
                    left: bar.n,
                    nature: bar.points ? 'points' : 'cards',
                    next: { name: bar.name, href: bar.href },
                  }
                : bar.kind === 'refused'
                  ? {
                      left: 1,
                      nature: 'cards',
                      say: bar.reading ? (
                        texts.refusedReading
                      ) : (
                        <>
                          <span className="iv-actionbar__num">{1}</span> {texts.refusedBar}
                        </>
                      ),
                    }
                  : { left: 1, nature: 'cards', say: bar.say }
      }
      next={
        bare
          ? undefined
          : sentNow
            ? { href: dossier, label: texts.footBack }
            : bar.kind === 'send'
              ? { href: '#', label: texts.send, onClick: send, busy: sending }
              : {
                  href:
                    bar.kind === 'left'
                      ? bar.href
                      : bar.kind === 'refused'
                        ? `#${REFUSAL_ANCHOR}`
                        : dossier,
                  blocked: true,
                  label: texts.send,
                }
      }
      // A section locked for a reason: « Revenir au dossier » alone ((suite) v20 state 5).
      // The refused item: « Reprendre plus tard » alone (v32 2 b).
      foot={
        sentNow || bare ? 'none' : bar.kind === 'say' || bar.kind === 'refused' ? 'later' : 'all'
      }
      laterHref={dossier}
      texts={{
        railTitle: '',
        railLabel: '',
        later: bar.kind === 'say' ? texts.footBack : texts.later,
        mobile: texts.mobile,
        next: texts.send,
        handoverTitle: texts.handoverTitle,
        handoverBody: texts.handoverBody,
        close: texts.close,
      }}
      locale={locale}
    >
      <div className="inv-tunnel inv-stack inv-gap24">
        {(toast || savedName || gone || back) && (
          <Toasts>
            {gone && (
              // One toast at a time (D0 v50): a failed « Annuler » says so in the same toast, heard
              // at once, its action « Réessayer » (v43 3 b); with an action it stays until closed.
              <Toast
                icon={backFailed ? 'error' : 'check-circle'}
                urgent={backFailed}
                action={{
                  label: backFailed ? texts.backRetry : texts.outUndo,
                  onClick: () => void putBack(),
                }}
                onClose={() => {
                  setGone(null)
                  setBackFailed(false)
                }}
                locale={locale}
              >
                {(backFailed ? texts.backFailed : texts.outToast).replace('{{name}}', gone.name)}
              </Toast>
            )}
            {back && (
              <Toast icon="check-circle" onClose={() => setBack(null)} locale={locale}>
                {texts.backToast.replace('{{name}}', back)}
              </Toast>
            )}
            {toast && (
              <Toast icon="check-circle" onClose={() => setToast(false)} locale={locale}>
                {texts.sentToast}
              </Toast>
            )}
            {savedName && (
              <Toast icon="check-circle" onClose={() => setSavedName(null)} locale={locale}>
                {texts.savedToast.replace('{{name}}', savedName)}
              </Toast>
            )}
          </Toasts>
        )}
        {sendFailed && (
          <StatusBanner tone="error" wide locale={locale}>
            {texts.sendFailed}
          </StatusBanner>
        )}
        <PageColumns main={main} side={side} stay />
        {!space && <p className="iv-t-caption iv-muted inv-tunnel-risk">{texts.risk}</p>}
      </div>
    </Journey>
  )
}
