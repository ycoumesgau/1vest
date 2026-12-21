'use client'

import type { Locale, MessageKey } from '@1vest/i18n'
import {
  AiTag,
  Badge,
  BottomSheet,
  Button,
  ContactCard,
  Dialog,
  Disclosure,
  fill,
  formatDate,
  type GraphNode,
  Icon,
  Note,
  OwnershipGraph,
  PersonNeed,
  PhaseBar,
  type Phases,
  StatusBanner,
  TextArea,
  Toast,
  Toasts,
  WhoActs,
  type WhoActsProps,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { Journey } from '@/components/journey'
import type { SpaceView } from '@/lib/dossier-frame'
import {
  type Aside,
  badgeOf,
  candidateMeta,
  counts,
  drawing,
  type EntityOwnership,
  edgeLabel,
  linkWords,
  markOf,
  OWNERSHIP_TEXT_MAX,
  type OwnLink,
  type OwnNode,
  order,
  owingOf,
  percent,
  reportedWords,
  roleOf,
  sourceWords,
  stopOf,
  type Tone,
  type Words,
} from '@/lib/entity-ownership'
import {
  answerMarks,
  answerNote,
  anywayWords,
  heldWords,
  notRetainedOf,
  reasonOnNode,
  refusedBanner,
  refusedOf,
  removedLine,
  removedNamed,
  removedNodeWords,
  removedOn,
  rowAnswer,
  seeables,
  statusLines,
} from '@/lib/entity-ownership-answers'
import { ReportDialog } from '../identite/identity-step'
import type { Texts as IdentityTexts } from '../identite/texts'
import { readItemOwnership } from '../piece-actions'
import { type SectionPiece, SectionPieces, type SectionPiecesTexts } from '../section-pieces'
import { actOnLink, markAnswersSeen, sendOwnership } from './actions'
import { LinkPanel, type PanelOpen } from './link-panel'
import { LinkReportDialog } from './link-report-dialog'
import { movedOf } from './moved'
import '../../../../tunnel.css'
import '../dossier.css'
import './detention.css'

/** The zoom's steps: « Réduire » and « Agrandir » move one step, the drawing starts at 1. */
const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5] as const

/** The register's officers reported in INV-62 (v50 11 c): what the line reads, and whether it may. */
export type Register = {
  canReport: boolean
  place: { holderId: string; fileId: string }
  texts: IdentityTexts
  failedPiece: string
  /** « Signalée le … », or 1vest's answer, when the officers' line was reported. */
  reported: { text: string; detail: string | null } | null
}

/**
 * French elision before a name (« représentant légal d’Audit Participations SAS »): « de {{x}} »
 * becomes « d’{{x}} » when the name begins with a vowel.
 */
export const elided = (
  template: string,
  values: Record<string, string | number>,
  locale: string,
) =>
  locale === 'fr'
    ? template.replace(/\bde \{\{(\w+)\}\}/g, (all, name: string) =>
        /^[aeiouyàâäéèêëîïôöùûüœæ]/i.test(String(values[name] ?? '')) ? `d’{{${name}}}` : all,
      )
    : template

type Toasted = { text: string; undo?: { linkId: string } } | null

/**
 * INV-63 « Détention et contrôle » (D1 v269 `Detention`, suite v30 #1072, v50 #1145): the graph of
 * who holds the entity up to the natural persons, its proposals to validate, the links the team
 * declares, what it set aside, the candidates the rules compute, and the send for review.
 */
export function OwnershipStep({
  id,
  dossier,
  space = null,
  updating = false,
  phases,
  at,
  who,
  view,
  mode,
  canFill,
  teamRoles,
  section,
  refusal,
  texts,
  countryNames,
  countries,
  pieces,
  pieceTexts,
  register,
  place,
  askedPieces,
  contact,
  common,
  locale,
}: {
  id: string
  dossier: string
  /** Outside an order (#1176): the space's head, where a send lands, the update's way back. */
  space?: SpaceView | null
  /** From INV-71's update, the card's change open: nothing sent, « Enregistrer » ((suite) v61 4). */
  updating?: boolean
  phases: Phases | null
  at: number
  who: Omit<WhoActsProps, 'band' | 'locale' | 'link' | 'linkAs'> | null
  view: EntityOwnership
  mode: 'fill' | 'reader' | 'sent'
  /** The caller may fill the file (`file.fill`): in review too, it corrects a refused link. */
  canFill: boolean
  /** A team member's role by user (« Préparateur », v30 18). */
  teamRoles: Record<string, string>
  section: {
    state: 'open' | 'in_review' | 'complete'
    canSend: boolean
    sentAt: string | null
    acceptedAt: string | null
  }
  /** Why « Envoyer pour revue » cannot go when the graph owes nothing (INV-61's rule). */
  refusal: string | null
  /** The `inv.ed.*` words, and the register's offices. */
  texts: Record<string, string>
  countryNames: Record<string, string>
  countries: { value: string; label: string }[]
  pieces: SectionPiece[]
  pieceTexts: SectionPiecesTexts
  register: Register | null
  /** Where a piece joined to a report goes (v50 11 d): the entity's holder and its file. */
  place?: { holderId: string; fileId: string } | null
  /** The pieces 1vest asks after a report: « Fournir » opens their zone in the box (v62 21 d). */
  askedPieces?: SectionPiece[]
  contact?: { name: string; role: string; email: string; phone: string; tel: string }
  common: Record<
    | 'back'
    | 'backToFile'
    | 'later'
    | 'mobile'
    | 'handoverTitle'
    | 'handoverBody'
    | 'close'
    | 'helpTitle'
    | 'helpBody'
    | 'risk'
    | 'preparer',
    string
  >
  locale: Locale
}) {
  const router = useRouter()
  const w: Words = useMemo(
    () => ({
      say: (key: MessageKey, values?: Record<string, string | number>) =>
        values ? fill(elided(texts[key] ?? '', values, locale), values) : (texts[key] ?? ''),
      day: (at: string) => formatDate(at, locale),
      l: locale,
    }),
    [texts, locale],
  )
  const say = w.say
  // A refused link to correct (v50 16 c), or a branch a status not retained left open (v62 20 c):
  // « À corriger » either way, and the team's gestures in review too.
  const toFix = view.toCorrect.length > 0
  const refusedIds = (view.refusedBranches ?? []).filter((nid) =>
    view.incomplete.some((i) => i.organisationId === nid),
  )
  const fixing = toFix || refusedIds.length > 0
  const sent = section.state === 'in_review'
  const [editing, setEditing] = useState(false)
  const [sentNow, setSentNow] = useState(false)
  // Completed after 1vest's word: a refused link corrected, or holders added above an entity
  // whose status was not retained (v62 20 e): « Renvoyer pour revue ».
  // Only after a decision since the last send: once sent again, the section is with 1vest.
  const branchCompleted =
    refusedIds.length === 0 &&
    view.nodes.some((n) => {
      const d = notRetainedOf(n)?.decision
      return !!d && (!section.sentAt || d.at > section.sentAt)
    })
  const fixedAfterRefusal = view.links.some((l) => l.correctedAfterRefusal) || branchCompleted
  // Sent, then changed (a refused link corrected or removed): « En préparation », « Renvoyer pour
  // revue » (v50 16 c), the file open or with compliance; `core` says it sendable then only.
  const resendable = Boolean(section.sentAt) && section.canSend && !sentNow
  // The section the team may change now: open, sent and taken back by « Modifier » (v50 16 d).
  const editable =
    mode === 'fill' &&
    view.open &&
    !sentNow &&
    section.state !== 'complete' &&
    (!sent || editing || fixing || resendable)
  // With compliance too, the team corrects or removes a link 1vest refused and sends it again
  // (v50 16 c): a refused link's own gestures and the send, never an addition (core's `can`).
  const acting =
    editable ||
    (mode === 'sent' &&
      canFill &&
      !sentNow &&
      section.state !== 'complete' &&
      (fixing || resendable))
  // The file with compliance and nothing for the team here: read as sent (v50 16 d), whatever the
  // section's own state, never « Encore … à valider » with no gesture to do it.
  const shownSent = sent || (mode === 'sent' && !acting)
  const [picked, setPicked] = useState<string | null>(null)
  const [sheet, setSheet] = useState<string | null>(null)
  const [panel, setPanel] = useState<PanelOpen | null>(null)
  const [discarding, setDiscarding] = useState<OwnLink | null>(null)
  const [why, setWhy] = useState('')
  const [removing, setRemoving] = useState<OwnLink | null>(null)
  const [reporting, setReporting] = useState(false)
  const [reportingLink, setReportingLink] = useState<OwnLink | null>(null)
  const [toast, setToast] = useState<Toasted>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [busy, start] = useTransition()
  const [step, setStep] = useState<number>(ZOOMS.indexOf(1))
  const graphRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const canvas = graphRef.current?.querySelector<HTMLElement>('.iv-graph__canvas')
    if (canvas) canvas.style.zoom = String(ZOOMS[step])
  }, [step])

  const name = (nodeId: string) => view.nodes.find((n) => n.id === nodeId)?.name ?? ''
  const countryName = (iso2: string) => countryNames[iso2] ?? iso2
  // The proposals in the graph's order; the current one, its node's if chosen, else the first.
  const base = drawing(view, w, countryName)
  const sort = order(base.nodes)
  const proposals = view.proposals
    .map((pid) => view.links.find((l) => l.id === pid))
    .filter((l): l is OwnLink => Boolean(l))
    .sort((a, b) => sort(a.from, b.from))
  const current = proposals.find((p) => p.from === picked) ?? proposals[0]
  const chosen = picked ?? current?.from
  const { nodes, edges } = drawing(view, w, countryName, chosen)
  const owing = owingOf(view, sort)

  // The section's pieces read once filed (v30 2): one not read yet is read here, one at a time,
  // « Lecture du document… » on its line, the next « en attente de lecture ».
  // A reading `core` refused (the day's share, a piece it cannot open) leaves no line: shown
  // here as not read (v30 2 c), never « en attente » for good.
  const [failedReads, setFailedReads] = useState<Map<string, string>>(() => new Map())
  const readings = (view.readings ?? []).map((r) => {
    const at = r.at === null ? failedReads.get(r.documentId) : undefined
    return at ? { ...r, at, found: null } : r
  })
  const [readingNow, setReadingNow] = useState<{ item: string; name: string } | null>(null)
  const [uploadReading, setUploadReading] = useState<string | null>(null)
  const tried = useRef<Set<string>>(new Set())
  const autoRead = mode === 'fill' && canFill && view.open
  const readingsRef = useRef(readings)
  readingsRef.current = readings
  useEffect(() => {
    if (!autoRead || readingNow || uploadReading) return
    const next = readingsRef.current.find((r) => r.at === null && !tried.current.has(r.documentId))
    if (!next) return
    tried.current.add(next.documentId)
    setReadingNow({ item: next.itemId, name: next.name })
    void readItemOwnership(id, next.itemId)
      .catch(() => ({ ok: false }))
      .then((answer) => {
        if (!answer.ok) {
          const at = new Date().toISOString()
          setFailedReads((m) => new Map(m).set(next.documentId, at))
        }
        setReadingNow(null)
        router.refresh()
      })
  })
  const readingAny = Boolean(readingNow || uploadReading)
  const shownPieces = pieces.map((p) => {
    const r = readings.find((x) => x.itemId === p.id)
    if (!r || readingNow?.item === p.id) return p
    const extra =
      r.at === null
        ? say('inv.ed.read.waiting')
        : r.found === 0
          ? say('inv.ed.read.none.mark', { date: w.day(r.at) })
          : null
    return extra ? { ...p, meta: p.meta ? `${p.meta} · ${extra}` : extra } : p
  })
  // « Aucun lien trouvé » (info) and « n'a pas pu être lu » (warning), with what to do (v30 2 b, c).
  const readBanners =
    mode === 'fill'
      ? readings.filter(
          (r) =>
            r.at !== null && (r.found === 0 || r.found === null) && readingNow?.item !== r.itemId,
        )
      : []

  // The one-time banners (v62 19 a, 21 a, 21 b): gone once seen, by « Voir le lien » or the node's
  // box opened; `core` keeps the mark per member, the page hides it at once.
  const [seenNow, setSeenNow] = useState<Set<string>>(() => new Set())
  const toSee = seeables(view, w).filter((x) => !seenNow.has(x.key))
  const markSeen = (keys: string[]) => {
    if (keys.length === 0) return
    setSeenNow((before) => new Set([...before, ...keys]))
    void markAnswersSeen(id, keys).catch(() => ({ ok: false }))
  }
  const toSeeRef = useRef(toSee)
  toSeeRef.current = toSee
  useEffect(() => {
    if (!picked) return
    const keys = toSeeRef.current.filter((x) => x.node === picked).map((x) => x.key)
    if (keys.length > 0) {
      setSeenNow((before) => new Set([...before, ...keys]))
      void markAnswersSeen(id, keys).catch(() => ({ ok: false }))
    }
  }, [picked, id])
  const unseen = toSee[0]

  // « Suivant : … », « Voir le lien »: the node chosen from the address (v30 6), the focus on its
  // card's first action, « Valider » or « Corriger ».
  // « Fournir » after a report (v62 21 d, 22 h): the asked piece's drop zone, open in the box.
  const [dropping, setDropping] = useState<string | null>(null)
  const askedPiece = (l: OwnLink) => {
    const itemId = l.answer?.kind === 'piece_requested' ? l.answer.itemId : null
    const piece = itemId ? askedPieces?.find((p) => p.id === itemId) : undefined
    return piece?.gesture === 'provide' && canFill ? piece : undefined
  }

  const focusOn = useRef<string | null>(null)
  const links = useRef(view.links)
  links.current = view.links
  const pieceOf = useRef(askedPiece)
  pieceOf.current = askedPiece
  useEffect(() => {
    const read = () => {
      const m = /^#ed-n-(.+)$/.exec(window.location.hash)
      if (m?.[1]) {
        focusOn.current = m[1]
        setPicked(m[1])
      }
      // `#lien-{id}` from INV-61's « Fournir » (v62 21 d'): the link's box, its zone open.
      const k = /^#lien-(.+)$/.exec(window.location.hash)
      const link = k?.[1] ? links.current.find((l) => l.id === k[1]) : undefined
      if (link) {
        const piece = pieceOf.current(link)
        setPicked(link.from)
        if (piece) setDropping(piece.id)
      }
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  useEffect(() => {
    if (!picked || focusOn.current !== picked) return
    focusOn.current = null
    const at = `[data-ed-node="${CSS.escape(picked)}"]`
    // The proposal's card first (« Valider »), else the node's box (« Corriger »).
    const card = document.querySelector(`.iv-proposal${at}`) ?? document.querySelector(at)
    card?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus()
  }, [picked])
  // Escape closes the node's box (v50 11).
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !panel && !discarding && !removing && !reporting && !reportingLink)
        setPicked(null)
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [panel, discarding, removing, reporting, reportingLink])

  /** A gesture of one click: `core` answers, the page is read again, the next proposal current. */
  const act = (link: OwnLink | Aside, action: 'validate' | 'restore', after?: () => void) => {
    if (busy) return
    setFailed(null)
    start(async () => {
      const r = await actOnLink(id, link.id, action).catch(() => ({ ok: false, status: 500 }))
      // A link changed meanwhile (409, 404, or core's `linkId` 400) is « moved », never « Réessayez ».
      if (!r.ok) setFailed(say(movedOf(r) ? 'inv.ed.error.moved' : 'inv.ed.error.failed'))
      if (r.ok) after?.()
      router.refresh()
    })
  }

  const send = () => {
    if (busy) return
    setFailed(null)
    start(async () => {
      const r = await sendOwnership(id).catch(() => ({ ok: false, status: 500 }))
      if (r.ok && space?.sent) return router.push(`${space.sent}ownership`)
      if (r.ok) {
        setEditing(false)
        setSentNow(true)
        setToast({ text: say('inv.ed.sent.toast') })
      } else if (r.status !== 409) setFailed(say('inv.ed.send.failed'))
      router.refresh()
    })
  }

  // --- 1vest's answer under a link's line (v62 19 a, 21 a, 21 c, 21 d).
  const answerBlock = (l: OwnLink): ReactNode => {
    const anyway = anywayWords(l, w)
    const note = answerNote(view, l, w)
    if (!anyway && !note) return null
    const piece = askedPiece(l)
    return (
      <>
        {anyway?.reason && (
          <div className="iv-box inv-ed-reason">
            <p className="iv-t-footnote inv-flat">
              <b>{say('inv.ed.box.reason')}</b>
              <br />
              {anyway.reason}
            </p>
          </div>
        )}
        {anyway?.discard && <p className="iv-t-footnote iv-muted inv-flat">{anyway.discard}</p>}
        {note && (
          <Note icon={note.icon}>
            {note.title && (
              <>
                <b>{note.title}</b>{' '}
              </>
            )}
            {note.body}
          </Note>
        )}
        {note?.report && <p className="iv-t-footnote iv-muted inv-flat">{note.report}</p>}
        {note?.need &&
          !note.need.given &&
          (piece ? (
            <>
              <PersonNeed onAction={() => setDropping(piece.id)} locale={locale}>
                {note.need.text}
              </PersonNeed>
              <SectionPieces
                id={id}
                pieces={[piece]}
                texts={pieceTexts}
                locale={locale}
                bare
                openFor={dropping === piece.id ? piece.id : null}
                onClose={() => setDropping(null)}
              />
            </>
          ) : (
            <Note icon="warning">{note.need.text}</Note>
          ))}
      </>
    )
  }

  // « Société anonyme · Bordeaux, France »: an entity's form and place (v62 20, 22 c).
  const placeLabel = (n: OwnNode & { kind: 'organisation' }, none: string) => {
    const where = [n.place?.city ?? null, n.place?.country ? countryName(n.place.country) : null]
      .filter(Boolean)
      .join(', ')
    return [n.legalForm ?? none, where].filter(Boolean).join(say('inv.ed.edge.sep'))
  }

  // --- The node's box (v50 11, 16 c; v30 12).
  const box = (nodeId: string): ReactNode => {
    const node = view.nodes.find((n) => n.id === nodeId)
    if (!node || nodeId === view.subject) return null
    const own = view.links.filter((l) => l.from === nodeId && l.state !== 'proposed')
    const hole = view.incomplete.find((i) => i.organisationId === nodeId)
    // The answers read on the node (v62): its statuses, a link 1vest removed after a report.
    const statuses = node.kind === 'organisation' ? statusLines(view, node, w) : []
    const refusedHere = refusedIds.includes(nodeId)
    const notRetained = notRetainedOf(node)
    const held = node.kind === 'organisation' ? heldWords(view, node, w) : null
    const removedHere = removedOn(view, nodeId, section.sentAt)
    const anyway = own.some((l) => l.validatedAnyway)
    if (own.length === 0 && !hole && removedHere.length === 0) return null
    const fromRegister = own.some((l) => l.origin === 'register')
    // A link read on a document is reported, never changed (v50 11 d): the note says so.
    const fromReading = own.some(
      (l) => l.origin === 'read' && l.state !== 'to_correct' && !l.validatedAnyway,
    )
    const anyGesture = own.some((l) => l.can.edit || l.can.remove || l.can.correctRefused)
    const kindLabel =
      node.kind === 'person'
        ? say('inv.ed.kind.person')
        : placeLabel(node, say('inv.ed.kind.entity'))
    return (
      <section
        className="iv-box inv-ed-box is-chosen"
        aria-labelledby={`ed-h-box-${nodeId}`}
        data-ed-node={nodeId}
      >
        <div className="iv-box__head">
          <h3 className="iv-box__title" id={`ed-h-box-${nodeId}`}>
            {node.name}
          </h3>
          <span className="iv-t-footnote iv-muted">{kindLabel}</span>
        </div>
        {hole && !refusedHere && (
          <div className="inv-ed-line">
            <StatusBanner tone="warning" title={say('inv.ed.incomplete.title')} locale={locale}>
              {say('inv.ed.incomplete.body', { name: node.name })}
            </StatusBanner>
            {editable && (
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="add"
                  onClick={() => setPanel({ kind: 'add', to: nodeId })}
                >
                  {say('inv.ed.incomplete.add')}
                </Button>
              </div>
            )}
          </div>
        )}
        {own.map((l) => {
          const badge = badgeOf(l, w)
          const reported = l.origin === 'register' && register?.reported
          // « Erreur signalée » on a read link (v50 11 d'): no gesture on the line meanwhile.
          const linkReported = reportedWords(l, w)
          const reportLink = mode === 'fill' &&
            l.origin === 'read' &&
            l.can.report &&
            !linkReported && (
              <Button
                key="report-link"
                variant="tertiary"
                size="sm"
                icon="flag"
                onClick={() => setReportingLink(l)}
              >
                {say('inv.ed.box.report')}
              </Button>
            )
          const registerReport = l.origin === 'register' &&
            l.type === 'legal_representative' &&
            register?.canReport &&
            !reported && (
              <Button
                key="report"
                variant="tertiary"
                size="sm"
                icon="flag"
                onClick={() => setReporting(true)}
              >
                {say('inv.ed.box.report')}
              </Button>
            )
          const gestures = acting
            ? [
                l.can.correctRefused && (
                  <Button
                    key="fix"
                    variant="primary"
                    size="sm"
                    onClick={() => setPanel({ kind: 'fix', link: l })}
                  >
                    {say('inv.ed.box.fix')}
                  </Button>
                ),
                l.can.edit && (
                  <Button
                    key="edit"
                    variant="secondary"
                    size="sm"
                    icon="edit"
                    onClick={() => setPanel({ kind: 'edit', link: l })}
                  >
                    {say('inv.ed.box.edit')}
                  </Button>
                ),
                l.can.remove && (
                  <Button
                    key="remove"
                    variant="tertiary"
                    size="sm"
                    icon="delete"
                    onClick={() => setRemoving(l)}
                  >
                    {say('inv.ed.box.remove')}
                  </Button>
                ),
                registerReport,
                reportLink,
              ].filter(Boolean)
            : // Sent, a link 1vest validated is still reported (v62 19 a, 21 a): core says when;
              // the register's line too, while the register may be reported (v50 11 d).
              [registerReport, reportLink].filter(Boolean)
          return (
            <div key={l.id} className="inv-ed-line">
              <p className="inv-flat">
                {say('inv.ed.sentence', { text: linkWords(view, l, w) })}
                <span className="inv-ed-meta">
                  {reported || linkReported ? (
                    <Badge tone="warning">{say('inv.ed.badge.reported')}</Badge>
                  ) : (
                    <Badge tone={badge.tone}>{badge.text}</Badge>
                  )}
                  {reported ? (
                    <span className="iv-t-footnote iv-muted">{register.reported?.text}</span>
                  ) : (
                    (answerMarks(view, l, w) ?? [linkReported ?? markOf(l, w)]).map((m) => (
                      <span key={m} className="iv-t-footnote iv-muted">
                        {m}
                      </span>
                    ))
                  )}
                </span>
              </p>
              {reported && register.reported?.detail && (
                <p className="iv-t-footnote inv-flat">{register.reported.detail}</p>
              )}
              {answerBlock(l)}
              {l.state === 'to_correct' && l.refused && (
                <div className="iv-box inv-ed-reason">
                  <p className="iv-t-footnote inv-flat">
                    <b>{say('inv.ed.box.reason')}</b>
                    <br />
                    {l.refused.reason}
                  </p>
                </div>
              )}
              {gestures.length > 0 && <div className="iv-hstack inv-ed-acts">{gestures}</div>}
            </div>
          )
        })}
        {statuses.map((st) => (
          <div key={st.status} className="inv-ed-line">
            <p className="inv-flat">
              {st.text}
              <span className="inv-ed-meta">
                <Badge tone={st.badge.tone}>{st.badge.text}</Badge>
                {st.mark && <span className="iv-t-footnote iv-muted">{st.mark}</span>}
              </span>
            </p>
            {st.source && <p className="iv-t-footnote iv-muted inv-flat">{st.source}</p>}
            {st.reason && (
              <div className="iv-box inv-ed-reason">
                <p className="iv-t-footnote inv-flat">
                  <b>{say('inv.ed.box.reason')}</b>
                  <br />
                  {st.reason}
                </p>
              </div>
            )}
          </div>
        ))}
        {refusedHere && notRetained && (
          <div className="iv-box inv-stack inv-gap8 inv-ed-refused">
            <div className="iv-box__head">
              <h4 className="iv-box__title">{say('inv.ed.incomplete.title')}</h4>
            </div>
            <p className="iv-t-footnote inv-flat">
              {say('inv.ed.ans.refused.body', {
                name: node.name,
                status: say(`inv.ed.ans.status.adj.${notRetained.status}`),
              })}
            </p>
            {acting && (
              <div>
                <Button size="sm" icon="add" onClick={() => setPanel({ kind: 'add', to: nodeId })}>
                  {say('inv.ed.incomplete.add')}
                </Button>
              </div>
            )}
            <p className="iv-t-footnote iv-muted inv-flat">
              {say('inv.ed.ans.refused.foot', {
                box: say(`inv.ed.node.stops.${notRetained.status}`),
              })}
            </p>
          </div>
        )}
        {held && <p className="iv-t-footnote iv-muted inv-flat">{held}</p>}
        {removedHere.map((r) => (
          <div key={r.linkId} className="inv-stack inv-gap8">
            {own.length > 0 && (
              <p className="iv-t-footnote iv-muted inv-flat">{removedNodeWords(view, r, w)}</p>
            )}
            <div className="iv-box__head">
              <h4 className="iv-box__title">{say('inv.ed.ans.removed.title')}</h4>
            </div>
            <p className="iv-t-footnote iv-muted inv-flat">{removedNamed(view, r, w)}</p>
            <Note icon="delete">
              <b>{say('inv.ed.ans.removed.at', { date: r.at ? w.day(r.at) : '' })}</b>{' '}
              {[
                r.reason ? say('inv.ed.ans.quote', { text: r.reason }) : '',
                say('inv.ed.ans.closed', { date: w.day(r.reportedAt) }),
              ]
                .filter(Boolean)
                .join(' ')}
            </Note>
          </div>
        ))}
        {anyway && mode === 'fill' && own.some((l) => l.validatedAnyway && l.can.report) && (
          <p className="iv-t-footnote iv-muted inv-flat">{say('inv.ed.ans.anyway.foot')}</p>
        )}
        {acting &&
          (anyGesture || fromRegister || fromReading) &&
          // An entity whose status is not retained has its own words (v62 20 c, 20 e).
          !(statuses.length > 0 && (refusedHere || held)) && (
            <p className="iv-t-footnote iv-muted inv-flat">
              {fromReading
                ? say('inv.ed.box.foot')
                : fromRegister
                  ? say('inv.ed.box.foot.register')
                  : statuses.length > 0
                    ? say('inv.ed.ans.box.foot.status')
                    : say('inv.ed.box.foot.added')}
            </p>
          )}
      </section>
    )
  }
  const boxed = picked ? box(picked) : null

  // --- The proposals (v269, v30 4 to 6).
  const proposalsBox =
    proposals.length > 0 || view.discarded.length > 0 || view.declared > 0 ? (
      <div className="iv-box inv-stack inv-gap12" id="ed-proposals">
        <div className="iv-box__head">
          <h3 className="iv-box__title">
            {proposals.length > 0
              ? say('inv.ed.proposals.title', { n: proposals.length })
              : say('inv.ed.proposals.title.none')}
          </h3>
        </div>
        {proposals.length === 0 ? (
          <p className="iv-t-footnote inv-flat inv-ed-done">
            <Icon name="check-circle" size="sm" />
            {say('inv.ed.proposals.done')}
          </p>
        ) : (
          proposals.map((p) => {
            const s = sourceWords(p.source, w)
            const isCurrent = p.id === current?.id
            return (
              <div
                key={p.id}
                id={`ed-p-${p.id}`}
                data-ed-node={isCurrent ? p.from : undefined}
                className={isCurrent ? 'iv-proposal inv-ed-current' : 'iv-proposal'}
              >
                <p className="iv-proposal__head">
                  <AiTag locale={locale} />
                  {name(p.from)}
                </p>
                <p>{say('inv.ed.sentence', { text: linkWords(view, p, w) })}</p>
                <p className="iv-proposal__src">
                  {s
                    ? say('inv.ed.proposal.source', { source: s })
                    : say('inv.ed.proposal.source.none')}
                </p>
                {editable ? (
                  <div className="iv-proposal__actions">
                    {p.can.validate && (
                      <Button size="sm" busy={busy && isCurrent} onClick={() => act(p, 'validate')}>
                        {say('inv.ed.validate')}
                      </Button>
                    )}
                    {p.can.correct && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPanel({ kind: 'correct', link: p })}
                      >
                        {say('inv.ed.correct')}
                      </Button>
                    )}
                    {p.can.discard && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setWhy('')
                          setDiscarding(p)
                        }}
                      >
                        {say('inv.ed.discard')}
                      </Button>
                    )}
                  </div>
                ) : (
                  <p className="iv-t-footnote iv-muted inv-flat">
                    {common.preparer
                      ? say('inv.ed.proposal.by', { name: common.preparer })
                      : say('inv.ed.proposal.by.team')}
                  </p>
                )}
              </div>
            )
          })
        )}
      </div>
    ) : null

  // --- « Liens du graphe » (v50 16 a): a summary, without buttons.
  const graphLinks = view.links
    .filter((l) => l.state !== 'proposed')
    .sort((a, b) => sort(a.from, b.from))
  const linksBox =
    graphLinks.length > 0 ? (
      <div className="iv-box inv-stack inv-gap12">
        <div className="iv-box__head">
          <h3 className="iv-box__title">{say('inv.ed.links.title', { n: graphLinks.length })}</h3>
        </div>
        <dl className="iv-kv iv-kv--stacked">
          {graphLinks.map((l) => {
            const badge = badgeOf(l, w)
            const reported = l.origin === 'register' && register?.reported
            const linkReported = reportedWords(l, w)
            return (
              <div key={l.id} className="inv-ed-kv">
                <dt>{name(l.from)}</dt>
                <dd>
                  {say('inv.ed.sentence', { text: linkWords(view, l, w) })}
                  <span className="inv-ed-meta">
                    {reported || linkReported ? (
                      <Badge tone="warning">{say('inv.ed.badge.reported')}</Badge>
                    ) : (
                      <Badge tone={badge.tone}>{badge.text}</Badge>
                    )}
                    <span className="iv-t-footnote iv-muted">
                      {reported ? register.reported?.text : (linkReported ?? markOf(l, w))}
                    </span>
                  </span>
                </dd>
              </div>
            )
          })}
        </dl>
        <p className="iv-t-footnote iv-muted inv-flat">{say('inv.ed.links.foot')}</p>
      </div>
    ) : null

  // --- What was set aside: « Liens écartés », « Liens retirés » (v30 5, v50 11 b).
  // 1vest's removals after a report come first, without « Rétablir » (v62 21 b).
  const byOnevest = view.removedByOnevest ?? []
  const asideBox = (rows: Aside[], kind: 'discarded' | 'removed') =>
    rows.length > 0 || (kind === 'removed' && byOnevest.length > 0) ? (
      <div className="iv-box" id={`ed-${kind}`}>
        <Disclosure
          plain
          summary={say(`inv.ed.${kind}.title`, {
            n: rows.length + (kind === 'removed' ? byOnevest.length : 0),
          })}
        >
          <ul className="iv-flat inv-stack inv-gap12">
            {kind === 'removed' &&
              byOnevest.map((r) => {
                const said = removedLine(view, r, w)
                return (
                  <li key={`e-${r.linkId}`} className="inv-stack inv-gap4">
                    <span className="iv-t-footnote iv-muted">{said.name}</span>
                    <span>
                      {said.text} {said.line}
                    </span>
                    {/* On the node until the next send, then here (v62 21 b). */}
                    {r.reason && !reasonOnNode(view, r, section.sentAt) && (
                      <span className="iv-t-footnote iv-muted">
                        {say('inv.ed.ans.removed.reason', { text: r.reason })}
                      </span>
                    )}
                  </li>
                )
              })}
            {rows.map((r) => {
              const by = r.by?.you ? say('inv.ed.who.you') : (r.by?.name ?? '')
              const line =
                kind === 'discarded'
                  ? r.reason
                    ? say('inv.ed.discarded.line.reason', {
                        who: by,
                        date: r.at ? w.day(r.at) : '',
                        reason: r.reason,
                      })
                    : say('inv.ed.discarded.line', { who: by, date: r.at ? w.day(r.at) : '' })
                  : say('inv.ed.removed.line', {
                      by: r.addedBy?.you ? say('inv.ed.who.you') : (r.addedBy?.name ?? ''),
                      added: r.addedAt ? w.day(r.addedAt) : '',
                      who: by,
                      date: r.at ? w.day(r.at) : '',
                    })
              return (
                <li key={r.id} className="inv-stack inv-gap4">
                  <span className="iv-t-footnote iv-muted">{r.fromName}</span>
                  <span>
                    {say('inv.ed.sentence', {
                      text: linkWords(
                        view,
                        { ...r, function: null, office: null },
                        w,
                        r.toName ?? '',
                      ),
                    })}{' '}
                    {line}
                  </span>
                  {editable && r.can.restore && (
                    <div>
                      <Button
                        variant="tertiary"
                        size="sm"
                        icon="history"
                        onClick={() => act(r, 'restore')}
                      >
                        {say(
                          kind === 'discarded'
                            ? 'inv.ed.discarded.restore'
                            : 'inv.ed.removed.restore',
                        )}
                      </Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </Disclosure>
      </div>
    ) : null

  // --- The candidates (v269, v30 12, 13, 17).
  const standing = view.candidates
    .filter((c) => !c.toValidate)
    .sort((a, b) => (b.shareBp ?? -1) - (a.shareBp ?? -1))
  const pending = view.candidates.filter((c) => c.toValidate)
  const candidates = [...standing, ...pending]
  const anyHolding = view.links.some((l) => counts(l) && l.type !== 'legal_representative')
  const metas = new Map(candidates.map((c) => [c.personId, candidateMeta(view, c, w)]))
  const anySplit = candidates.some((c) => metas.get(c.personId)?.includes(say('inv.ed.cand.split')))
  const repOnly = standing.length > 0 && standing.every((c) => c.basis === 'legal_representative')
  const candidatesBox = (
    <section
      className="iv-box inv-stack inv-gap12 inv-ed-cand"
      aria-labelledby="ed-h-cand"
      id="ed-cand"
    >
      <h2 className="iv-t-headline" id="ed-h-cand">
        {say('inv.ed.cand.title')}
      </h2>
      <p className="iv-t-footnote iv-muted inv-flat">{say('inv.ed.cand.rule')}</p>
      {view.incomplete
        .filter((i) => i.capitalBp > 0)
        .map((i) => (
          <StatusBanner key={i.organisationId} tone="warning" locale={locale}>
            {say('inv.ed.cand.incomplete', {
              percent: percent(i.capitalBp, locale),
              name: i.name ?? name(i.organisationId),
            })}
          </StatusBanner>
        ))}
      {!anyHolding && candidates.length === 0 ? (
        <p className="inv-flat">{say('inv.ed.cand.none')}</p>
      ) : candidates.length === 0 ? (
        <p className="inv-flat">{say('inv.ed.cand.nobody')}</p>
      ) : (
        <ul className="iv-list iv-flat">
          {candidates.map((c) => {
            const shown =
              c.shareBp !== null && c.basis !== 'legal_representative' && c.basis !== 'other_means'
            return (
              <li key={c.personId}>
                <div className="iv-listitem">
                  <span className="iv-listitem__lead">
                    <Icon name="person" />
                  </span>
                  <span className="iv-listitem__text">
                    <span className="iv-listitem__title">{c.name ?? name(c.personId)}</span>
                    <span className="iv-listitem__meta">{metas.get(c.personId)}</span>
                  </span>
                  <span className="iv-listitem__trail">
                    {c.toValidate && <Badge tone="warning">{say('inv.ed.cand.to_validate')}</Badge>}
                    {c.basis === 'legal_representative' && (
                      <Badge tone="neutral">{say('inv.ed.cand.rep')}</Badge>
                    )}
                    {shown && (
                      <b className={c.toValidate ? 'iv-tnum iv-muted' : 'iv-tnum'}>
                        {percent(c.shareBp as number, locale)}
                      </b>
                    )}
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {anySplit && <Note>{say('inv.ed.cand.split.note')}</Note>}
      {repOnly && <Note>{say('inv.ed.cand.rep.note')}</Note>}
      {editable && (
        <div>
          <Button variant="tertiary" size="sm" onClick={() => setPanel({ kind: 'control' })}>
            {say('inv.ed.cand.control')}
          </Button>
        </div>
      )}
      <p className="iv-t-footnote iv-muted inv-flat">{say('inv.ed.cand.sign')}</p>
    </section>
  )

  // --- What an answer of 1vest changes on a line of the list (v62 22 a to 22 h).
  const rowExtra = (g: GraphNode, link?: OwnLink): RowExtra | null => {
    if (link) {
      const a = rowAnswer(link, w)
      if (a) {
        const piece = askedPiece(link)
        return {
          ...(a.badge ? { badge: a.badge } : {}),
          note: a.note,
          action:
            a.provide && piece ? (
              <Button
                size="sm"
                onClick={() => {
                  setDropping(piece.id)
                  setSheet(link.from)
                }}
              >
                {say('inv.ed.ans.piece.provide')}
              </Button>
            ) : undefined,
        }
      }
      const marks = answerMarks(view, link, w)
      if (link.answer?.kind === 'corrected' && marks)
        return { note: marks.join(say('inv.ed.ans.marks.sep')) }
    }
    const n = view.nodes.find((x) => x.id === g.id)
    if (n?.kind !== 'organisation' || !n.statuses) return null
    const not = notRetainedOf(n)
    if (not?.decision && refusedIds.includes(n.id))
      return {
        note: say('inv.ed.ans.row.not_retained', {
          status: say(`inv.ed.ans.status.adj.${not.status}`),
          date: w.day(not.decision.at),
        }),
        action: acting ? (
          <Button
            variant="secondary"
            size="sm"
            icon="add"
            onClick={() => setPanel({ kind: 'add', to: n.id })}
          >
            {say('inv.ed.incomplete.add')}
          </Button>
        ) : undefined,
      }
    const stop = stopOf(n)
    if (!stop || typeof g.flag !== 'string' || g.state) return null
    return stop.confirmed
      ? { badge: { tone: 'success', text: g.flag } }
      : {
          badge: { tone: 'neutral', text: g.flag },
          note: say('inv.ed.ans.row.stops', { kind: placeLabel(n, g.kind.label) }),
        }
  }
  // The graph's nodes: a status 1vest confirmed carries the check (v62 20 b).
  const graphNodes = nodes.map((g) => {
    const n = view.nodes.find((x) => x.id === g.id)
    const stop = n?.kind === 'organisation' && n.statuses ? stopOf(n) : null
    return stop?.confirmed && typeof g.flag === 'string' && !g.state
      ? {
          ...g,
          flag: (
            <>
              <Icon name="check-circle" />
              {g.flag}
            </>
          ),
        }
      : g
  })

  // --- The list under 600 px (v30 18): the entity on top, its holders indented under it.
  const hasBox = (nodeId: string) => box(nodeId) !== null
  const narrow = (
    <NarrowList
      nodes={nodes}
      view={view}
      w={w}
      unlinked={view.unlinked.map((p) => ({
        ...p,
        role: p.userId ? (teamRoles[p.userId] ?? null) : null,
      }))}
      open={(nodeId) => {
        if (!hasBox(nodeId)) return
        setPicked(nodeId)
        setSheet(nodeId)
      }}
      hasBox={hasBox}
      extra={rowExtra}
      add={
        editable ? (
          <Button
            variant="secondary"
            size="sm"
            icon="add"
            className="inv-ed-addwide"
            onClick={() => setPanel({ kind: 'add' })}
          >
            {say('inv.ed.graph.add')}
          </Button>
        ) : null
      }
      locale={locale}
    />
  )

  // --- The head: its badge and its banner (v50 16).
  const headBadge = fixing ? (
    <Badge tone="warning">{say('inv.ed.state.to_correct')}</Badge>
  ) : section.state === 'complete' ? (
    <Badge tone="success">{say('inv.ed.state.validated')}</Badge>
  ) : resendable ? (
    <Badge tone="warning">{say('inv.ed.state.preparing')}</Badge>
  ) : shownSent || sentNow ? (
    <Badge tone="info">{say('inv.ed.state.review')}</Badge>
  ) : fixedAfterRefusal && section.sentAt ? (
    <Badge tone="warning">{say('inv.ed.state.preparing')}</Badge>
  ) : null
  const firstFix = owing?.kind === 'fix' ? owing.first : null
  const refused = refusedBanner(view, refusedOf(view, sort), w)
  const lead =
    mode === 'reader' ? (
      <p className="iv-note inv-flat">
        <Icon name="visibility" />
        <span>
          {common.preparer
            ? say('inv.ed.reader.note', { name: common.preparer })
            : say('inv.ed.reader.note.team')}
        </span>
      </p>
    ) : refused && !toFix ? (
      <StatusBanner
        tone="error"
        wide
        title={refused.title}
        actions={
          <Button variant="secondary" size="sm" onClick={() => setPicked(refused.first)}>
            {say('inv.ed.ans.banner.refused.see')}
          </Button>
        }
        locale={locale}
      >
        {refused.body}
      </StatusBanner>
    ) : fixing ? (
      <StatusBanner
        tone="error"
        wide
        title={say(
          view.toCorrect.length === 1
            ? 'inv.ed.banner.fix.title.one'
            : 'inv.ed.banner.fix.title.other',
          { n: view.toCorrect.length },
        )}
        actions={
          firstFix ? (
            <Button variant="secondary" size="sm" onClick={() => setPicked(firstFix)}>
              {say('inv.ed.banner.fix.see')}
            </Button>
          ) : undefined
        }
        locale={locale}
      >
        {view.toCorrect.length === 1
          ? say('inv.ed.banner.fix.body.one', { name: firstFix ? name(firstFix) : '' })
          : say('inv.ed.banner.fix.body.other', { n: view.toCorrect.length })}
      </StatusBanner>
    ) : section.state === 'complete' ? (
      <StatusBanner tone="success" wide locale={locale}>
        {say('inv.ed.banner.validated', {
          date: section.acceptedAt ? w.day(section.acceptedAt) : '',
        })}
      </StatusBanner>
    ) : (shownSent || sentNow) && !editing && !resendable ? (
      <StatusBanner
        tone="info"
        wide
        title={say('inv.ed.banner.sent.title', {
          date: w.day(section.sentAt ?? new Date().toISOString()),
        })}
        actions={
          mode === 'fill' && view.open && !sentNow ? (
            <Button variant="secondary" size="sm" icon="edit" onClick={() => setEditing(true)}>
              {say('inv.ed.banner.sent.edit')}
            </Button>
          ) : undefined
        }
        locale={locale}
      >
        {say(
          view.declared === 1 ? 'inv.ed.banner.sent.body.one' : 'inv.ed.banner.sent.body.other',
          { n: view.declared },
        )}
      </StatusBanner>
    ) : (
      <p className="iv-t-subhead inv-flat">
        {proposals.length > 0
          ? say('inv.ed.sub.read')
          : view.documents.length === 0
            ? say('inv.ed.sub.none')
            : say('inv.ed.sub.done')}
      </p>
    )

  // --- The bar (v269, v30 6, 12; v50 16): what still holds the section, or the send.
  const doneNow =
    sentNow || ((shownSent || section.state === 'complete') && !editing && !fixing && !resendable)
  const bare = mode === 'reader'
  const resend = Boolean(section.sentAt) && fixedAfterRefusal
  const owingSay = owing
    ? owing.kind === 'owed'
      ? say(owing.n === 1 ? 'inv.ed.bar.owed.one' : 'inv.ed.bar.owed.other', {
          names: owing.names.join(', '),
        })
      : say(`inv.ed.bar.${owing.kind}.${owing.n === 1 ? 'one' : 'other'}` as MessageKey, {
          n: owing.n,
          names: owing.names.join(', '),
        })
    : null
  // From the update, what the graph owes or a piece the section owes holds « Enregistrer »
  // ((suite) v61 4 c): `refusal` is then the pieces' sentence alone.
  const sendable = !owing && (updating ? !refusal : section.canSend && acting)
  const left = bare
    ? undefined
    : doneNow
      ? {
          left: 0,
          nature: 'points' as const,
          doneSay:
            section.state === 'complete'
              ? say('inv.ed.bar.validated', {
                  date: section.acceptedAt ? w.day(section.acceptedAt) : '',
                })
              : say('inv.ed.bar.sent', {
                  date: w.day(section.sentAt ?? new Date().toISOString()),
                }),
        }
      : owing
        ? {
            left: owing.n,
            nature: 'points' as const,
            say: owingSay,
            ...(owing.kind !== 'owed'
              ? { next: { name: name(owing.first), href: `#ed-n-${owing.first}` }, sayNext: true }
              : {}),
          }
        : sendable
          ? {
              left: 0,
              nature: 'points' as const,
              doneSay: resend
                ? say(
                    view.links.some((l) => l.correctedAfterRefusal)
                      ? 'inv.ed.bar.fixed'
                      : 'inv.ed.ans.bar.completed',
                  )
                : say('inv.ed.bar.declared'),
            }
          : {
              left: 1,
              nature: 'points' as const,
              say: refusal ?? say('inv.ed.bar.declared'),
              next: { name: '', href: '#ed-cand' },
            }
  const sendLabel = resend ? say('inv.ed.resend') : say('inv.ed.send')
  const next = bare
    ? undefined
    : doneNow
      ? { href: dossier, label: common.backToFile }
      : sendable
        ? { href: '#', label: sendLabel, onClick: send, busy }
        : {
            href: owing && owing.kind !== 'owed' ? `#ed-n-${owing.first}` : '#ed-cand',
            blocked: true,
            label: sendLabel,
          }

  const graph = (
    <div ref={graphRef} className="inv-ed-graph" id="ed-graph">
      <OwnershipGraph
        label={say('inv.ed.graph.label', { name: name(view.subject) })}
        nodes={graphNodes}
        edges={edges}
        subject={view.subject}
        selected={chosen}
        onSelect={(nodeId) => setPicked(nodeId === picked ? null : nodeId)}
        status={
          readingAny ? (
            <>
              <Icon name="hourglass" size="sm" />
              {say('inv.ed.read.status')}
            </>
          ) : undefined
        }
        tools={
          <>
            <b>{say('inv.ed.title')}</b>
            {editable && (
              <Button
                variant="secondary"
                size="sm"
                icon="add"
                onClick={() => setPanel({ kind: 'add' })}
              >
                {say('inv.ed.graph.add')}
              </Button>
            )}
            <button
              type="button"
              className="iv-iconbtn"
              aria-label={say('inv.ed.graph.zoom_out')}
              title={say('inv.ed.graph.zoom_out')}
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              <Icon name="zoom-out" />
            </button>
            <button
              type="button"
              className="iv-iconbtn"
              aria-label={say('inv.ed.graph.zoom_in')}
              title={say('inv.ed.graph.zoom_in')}
              disabled={step === ZOOMS.length - 1}
              onClick={() => setStep((s) => Math.min(ZOOMS.length - 1, s + 1))}
            >
              <Icon name="zoom-in" />
            </button>
          </>
        }
        validatedLegend={say('inv.ed.legend.declared')}
        proposedLegend={say('inv.ed.legend.proposed')}
        uboLegend={say('inv.ed.legend.ubo')}
        legend={[
          ...(view.incomplete.length > 0
            ? [
                <>
                  <Icon name="warning" size="sm" />
                  {say('inv.ed.legend.incomplete')}
                </>,
              ]
            : []),
          ...(toFix
            ? [
                <>
                  <Icon name="warning" size="sm" />
                  {say('inv.ed.legend.to_correct')}
                </>,
              ]
            : []),
          say('inv.ed.legend.direction'),
        ]}
        list={narrow}
        locale={locale}
      />
    </div>
  )

  return (
    <Journey
      space={space}
      phases={
        <>
          {phases && <PhaseBar phases={phases} at={at} linkAs={NextLink} locale={locale} />}
          {who && <WhoActs {...who} band locale={locale} />}
        </>
      }
      back={
        <NextLink className="iv-link iv-link--back" href={dossier}>
          <Icon name="chevron-left" />
          {common.back}
        </NextLink>
      }
      title={say('inv.ed.title')}
      save={headBadge ?? undefined}
      left={left}
      next={next}
      foot={bare ? 'none' : doneNow ? 'none' : sendable ? 'all' : 'later'}
      laterHref={dossier}
      texts={{
        railTitle: '',
        railLabel: '',
        later: common.backToFile,
        mobile: common.mobile,
        next: sendLabel,
        handoverTitle: common.handoverTitle,
        handoverBody: common.handoverBody,
        close: common.close,
      }}
      locale={locale}
    >
      <div className="inv-tunnel inv-stack inv-gap24 inv-ed">
        {toast && (
          <Toasts>
            <Toast
              icon="check-circle"
              onClose={() => setToast(null)}
              action={
                toast.undo
                  ? {
                      label: say('inv.ed.toast.undo'),
                      onClick: () => {
                        const undo = toast.undo
                        setToast(null)
                        if (undo) act({ id: undo.linkId } as Aside, 'restore')
                      },
                    }
                  : undefined
              }
              locale={locale}
            >
              {toast.text}
            </Toast>
          </Toasts>
        )}
        {failed && (
          <StatusBanner tone="error" wide locale={locale}>
            {failed}
          </StatusBanner>
        )}
        {unseen && (
          <StatusBanner
            tone="info"
            wide
            className="inv-ed-answered"
            title={unseen.title}
            actions={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  markSeen([unseen.key])
                  if (unseen.node) setPicked(unseen.node)
                  else window.location.hash = 'ed-removed'
                }}
              >
                {say('inv.ed.ans.banner.see')}
              </Button>
            }
            locale={locale}
          >
            {unseen.body}
          </StatusBanner>
        )}
        {lead}
        {pieces.length > 0 && (
          <div className="inv-ei-reqs">
            <SectionPieces
              id={id}
              pieces={shownPieces}
              texts={pieceTexts}
              reading={readingNow}
              onReading={setUploadReading}
              locale={locale}
            />
          </div>
        )}
        {readBanners.map((r) => {
          const none = r.found === 0
          const piece = pieces.find((p) => p.id === r.itemId)
          return (
            <StatusBanner
              key={r.itemId}
              tone={none ? 'info' : 'warning'}
              wide
              className="inv-ed-read"
              title={say(none ? 'inv.ed.read.none.title' : 'inv.ed.read.failed.title')}
              actions={
                piece?.gesture === 'replace' || editable ? (
                  <>
                    {piece?.gesture === 'replace' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          window.location.hash = `piece-${r.itemId}`
                        }}
                      >
                        {say('inv.ed.read.replace')}
                      </Button>
                    )}
                    {editable && (
                      <Button
                        variant="tertiary"
                        size="sm"
                        icon="add"
                        onClick={() => setPanel({ kind: 'add', doc: r.documentId })}
                      >
                        {say('inv.ed.read.by_hand')}
                      </Button>
                    )}
                  </>
                ) : undefined
              }
              locale={locale}
            >
              {none
                ? say(
                    r.kind === 'share_register'
                      ? 'inv.ed.read.none.body.share_register'
                      : 'inv.ed.read.none.body',
                    { name: r.name },
                  )
                : say('inv.ed.read.failed.body', { name: r.name })}
            </StatusBanner>
          )
        })}
        {graph}
        <div className="inv-ed-cols">
          <div className="iv-graphside inv-ed-side">
            {!sheet && boxed}
            {proposalsBox}
            {linksBox}
            {asideBox(view.discarded, 'discarded')}
            {asideBox(view.removed, 'removed')}
          </div>
          {candidatesBox}
        </div>
        <section className="iv-box inv-stack inv-gap8 inv-ed-help" aria-labelledby="ed-h-help">
          <h2 className="iv-t-headline" id="ed-h-help">
            {common.helpTitle}
          </h2>
          <p className="iv-t-footnote">{common.helpBody}</p>
          <ContactCard contact={contact} plain locale={locale} />
        </section>
        {!space && <p className="iv-t-caption iv-muted inv-tunnel-risk">{common.risk}</p>}
      </div>
      {sheet && (
        <BottomSheet open onClose={() => setSheet(null)} title={name(sheet)} locale={locale}>
          {box(sheet)}
        </BottomSheet>
      )}
      {panel && (
        <LinkPanel
          id={id}
          view={view}
          open={panel}
          w={w}
          countries={countries}
          onClose={() => setPanel(null)}
          onDone={({ toast: said, node }) => {
            setPanel(null)
            setSheet(null)
            if (said) setToast({ text: said })
            if (node) setPicked(node)
            router.refresh()
          }}
          onMoved={() => {
            setPanel(null)
            setFailed(say('inv.ed.error.moved'))
            router.refresh()
          }}
          locale={locale}
        />
      )}
      {discarding && (
        <Dialog
          open
          role="alertdialog"
          onClose={() => setDiscarding(null)}
          title={say('inv.ed.discard.title')}
          actions={
            <>
              <Button variant="secondary" onClick={() => setDiscarding(null)}>
                {say('inv.ed.discard.keep')}
              </Button>
              <Button
                busy={busy}
                onClick={() => {
                  const link = discarding
                  start(async () => {
                    const r = await actOnLink(id, link.id, 'discard', {
                      reason: why.trim() || null,
                    }).catch(() => ({ ok: false, status: 500 }))
                    setDiscarding(null)
                    if (r.ok)
                      setToast({ text: say('inv.ed.toast.discarded'), undo: { linkId: link.id } })
                    else setFailed(say(movedOf(r) ? 'inv.ed.error.moved' : 'inv.ed.error.failed'))
                    router.refresh()
                  })
                }}
              >
                {say('inv.ed.discard.go')}
              </Button>
            </>
          }
          locale={locale}
        >
          <p>
            {say('inv.ed.discard.body', {
              link: say('inv.ed.link.named', {
                name: name(discarding.from),
                link: lower(linkWords(view, discarding, w)),
              }),
            })}
          </p>
          <TextArea
            label={say('inv.ed.discard.why')}
            optional
            help={say('inv.ed.discard.why.help')}
            value={why}
            onChange={(text) => setWhy(text.slice(0, OWNERSHIP_TEXT_MAX))}
            maxLength={OWNERSHIP_TEXT_MAX}
            rows={2}
            locale={locale}
          />
        </Dialog>
      )}
      {removing && (
        <Dialog
          open
          role="alertdialog"
          onClose={() => setRemoving(null)}
          title={say('inv.ed.remove.title')}
          actions={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>
                {say('inv.ed.remove.keep')}
              </Button>
              <Button
                busy={busy}
                onClick={() => {
                  const link = removing
                  start(async () => {
                    const r = await actOnLink(id, link.id, 'remove').catch(() => ({
                      ok: false,
                      status: 500,
                    }))
                    setRemoving(null)
                    if (r.ok) {
                      setPicked(null)
                      // « Annuler » restores, which `core` does only while the file is open.
                      setToast({
                        text: say('inv.ed.toast.removed'),
                        ...(view.open ? { undo: { linkId: link.id } } : {}),
                      })
                    } else setFailed(say(movedOf(r) ? 'inv.ed.error.moved' : 'inv.ed.error.failed'))
                    router.refresh()
                  })
                }}
              >
                {say('inv.ed.remove.go')}
              </Button>
            </>
          }
          locale={locale}
        >
          <p>
            {say('inv.ed.remove.body', {
              link: say('inv.ed.link.named', {
                name: name(removing.from),
                link: lower(linkWords(view, removing, w)),
              }),
              who: removing.declared?.by?.you
                ? say('inv.ed.who.you')
                : (removing.declared?.by?.name ?? ''),
              date: w.day(removing.addedAt ?? removing.declared?.at ?? new Date().toISOString()),
            })}
          </p>
          <p>{say('inv.ed.remove.what')}</p>
          {alone(view, removing) && (
            <p>{say('inv.ed.remove.alone', { name: name(removing.from) })}</p>
          )}
          <p>{say('inv.ed.remove.where')}</p>
        </Dialog>
      )}
      {reportingLink && (
        <LinkReportDialog
          id={id}
          link={reportingLink}
          name={name(reportingLink.from)}
          view={view}
          place={place ?? null}
          w={w}
          onClose={() => setReportingLink(null)}
          onDone={() => {
            setReportingLink(null)
            setToast({ text: say('inv.ed.toast.reported') })
            router.refresh()
          }}
          locale={locale}
        />
      )}
      {reporting && register && (
        <ReportDialog
          id={id}
          place={register.place}
          texts={register.texts}
          failedPiece={register.failedPiece}
          preset="officers"
          onClose={() => setReporting(false)}
          onDone={() => {
            setReporting(false)
            setToast({ text: say('inv.ed.toast.reported') })
            router.refresh()
          }}
          locale={locale}
        />
      )}
    </Journey>
  )
}

/** « Pleine propriété … » inside a sentence: « Bastien Montclar, pleine propriété … ». */
const lower = (text: string) => text.replace(/^./, (c) => c.toLowerCase())

/** Whether the link's holder has no other link: its node leaves the graph with it (v50 11 b). */
const alone = (o: EntityOwnership, l: OwnLink) =>
  !o.links.some((x) => x.id !== l.id && (x.from === l.from || x.to === l.from))

type Row = { node: GraphNode; link?: OwnLink; again?: string; note?: string; under: Row[] }
type RowExtra = { badge?: { tone: Tone; text: string }; note?: string; action?: ReactNode }

/**
 * The graph under 600 px (v30 18): the entity on top, its holders indented under it, each line
 * with its link; a holder by a second path says so once; the people with no link apart, last.
 * A person's office at the subscriber is no line of its own when the person holds otherwise: it
 * is the note of the person's first line (« Présidence, reprise du registre »).
 */
function NarrowList({
  nodes,
  view,
  w,
  unlinked,
  open,
  hasBox,
  add,
  extra,
  locale,
}: {
  nodes: GraphNode[]
  view: EntityOwnership
  w: Words
  /** What 1vest's answer changes on a line (v62 22 a to 22 h): its badge, its mark, a gesture. */
  extra: (node: GraphNode, link?: OwnLink) => RowExtra | null
  /** The entity's people with no link, with their role in the team when they are a member. */
  unlinked: { id: string; name: string; userId: string | null; role: string | null }[]
  open: (id: string) => void
  hasBox: (id: string) => boolean
  add: ReactNode
  locale: Locale
}) {
  const { say } = w
  const subject = view.subject
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const isRep = (l: OwnLink) => l.type === 'legal_representative' && l.to === subject
  const holds = new Set(view.links.filter((l) => !isRep(l)).map((l) => l.from))
  const officeNote = new Map<string, string>()
  for (const l of view.links) {
    if (!isRep(l) || !holds.has(l.from) || officeNote.has(l.from)) continue
    const role = roleOf(l, w) ?? say('inv.ed.edge.legal_representative')
    officeNote.set(
      l.from,
      l.origin === 'register' || l.state === 'register'
        ? say('inv.ed.list.office.register', { function: role })
        : role,
    )
  }
  const shown = view.links.filter((l) => byId.has(l.from) && !(isRep(l) && holds.has(l.from)))
  const placed = new Map<string, string>()
  const under = (id: string, seen: Set<string>): Row[] =>
    shown.flatMap((link): Row[] => {
      const node = link.to === id && !seen.has(link.from) ? byId.get(link.from) : undefined
      if (!node) return []
      const first = placed.get(node.id)
      if (first !== undefined)
        return [{ node, link, again: say('inv.ed.list.again', { name: first }), under: [] }]
      placed.set(node.id, byId.get(id)?.name ?? '')
      return [
        {
          node,
          link,
          note: officeNote.get(node.id),
          under: under(node.id, new Set([...seen, node.id])),
        },
      ]
    })
  const root = byId.get(subject)
  const tree: Row | null = root ? { node: root, under: under(subject, new Set([subject])) } : null
  const loose = nodes.filter((n) => n.id !== subject && !placed.has(n.id))
  const line = (row: Row, key: string): ReactNode => {
    const { node, link } = row
    const person = node.kind.icon === 'person'
    const proposed = link ? link.state === 'proposed' : node.state === 'proposed'
    const fixing = link?.state === 'to_correct'
    const entityFlag =
      !person && node.flag && node.state !== 'proposed' && node.state !== 'incomplete'
    const note = proposed && link ? markOf(link, w) : row.note
    const x = row.again || proposed || fixing ? null : extra(node, link)
    return (
      <li key={key} className={proposed ? 'is-proposed' : undefined}>
        <div>
          <b>{node.name}</b>
          {node.state === 'subject' && <Badge tone="plain">{node.kind.label}</Badge>}
          {link && <span>{edgeLabel(view, link, w)}</span>}
          {hasBox(node.id) && !row.again && (
            <button
              type="button"
              className="iv-iconbtn inv-ed-open"
              aria-label={say('inv.ed.list.open', { name: node.name })}
              title={say('inv.ed.list.open', { name: node.name })}
              onClick={() => open(node.id)}
            >
              <Icon name="chevron-right" />
            </button>
          )}
          {fixing ? (
            <Badge tone="error">{say('inv.ed.badge.to_correct')}</Badge>
          ) : proposed ? (
            <Badge tone="warning">
              {link?.origin === 'read' && (
                <>
                  <AiTag locale={locale} />{' '}
                </>
              )}
              {say('inv.ed.legend.proposed')}
            </Badge>
          ) : x?.badge ? (
            <Badge tone={x.badge.tone}>{x.badge.text}</Badge>
          ) : (
            !row.again &&
            (node.state === 'incomplete' ? (
              <Badge tone="warning">{node.flag}</Badge>
            ) : (
              person && node.flag && <Badge tone="info">{node.flag}</Badge>
            ))
          )}
          {!person && node.state !== 'subject' && (
            <small>
              {x?.note
                ? x.note
                : x?.badge
                  ? node.kind.label
                  : entityFlag
                    ? say('inv.ed.list.kind', {
                        kind: node.kind.label,
                        flag: typeof node.flag === 'string' ? node.flag : '',
                      })
                    : node.kind.label}
            </small>
          )}
          {row.again ? (
            <small>{row.again}</small>
          ) : person && x?.note ? (
            <small>{x.note}</small>
          ) : (
            note && <small>{note}</small>
          )}
          {x?.action}
        </div>
        {row.under.length > 0 && <ul>{row.under.map((r, i) => line(r, `${key}-${i}`))}</ul>}
      </li>
    )
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: a nested list, not a form group
    <div className="iv-graphlist inv-ed-list" role="group" aria-label={say('inv.ed.title')}>
      <div className="inv-ed-listtools">
        <b>{say('inv.ed.title')}</b>
        {add}
      </div>
      {tree && <ul>{line(tree, 'root')}</ul>}
      {(loose.length > 0 || unlinked.length > 0) && (
        <>
          <p className="iv-t-footnote inv-flat">
            <b>{say('inv.ed.list.loose')}</b>
          </p>
          <ul>
            {loose.map((n) => line({ node: n, under: [] }, `l-${n.id}`))}
            {unlinked.map((p) => (
              <li key={`u-${p.id}`}>
                <div>
                  <b>{p.name}</b>
                  <span>
                    {p.role
                      ? say('inv.ed.list.loose.role', { role: p.role })
                      : say('inv.ed.list.loose.line')}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="iv-graph__legend inv-ed-listlegend">
        <span>
          <i />
          {say('inv.ed.legend.declared')}
        </span>
        <span>
          <i className="is-proposed" />
          {say('inv.ed.legend.proposed')}
        </span>
        <span>{say('inv.ed.legend.list')}</span>
      </p>
    </div>
  )
}
