'use client'

import type { Locale } from '@1vest/i18n'
import {
  type ActionLeft,
  Avatar,
  Badge,
  type BadgeTone,
  type BannerTone,
  BottomSheet,
  Button,
  ButtonLink,
  ContactCard,
  Dialog,
  dialogSheetMedia,
  EmptyState,
  FileHead,
  FoldCard,
  FoldCards,
  fill,
  Icon,
  IconButton,
  type IconName,
  Menu,
  type MenuEntry,
  PageColumns,
  PhaseBar,
  type Phases,
  RadioCard,
  RadioCards,
  RequirementItem,
  Requirements,
  SegmentedControl,
  Spinner,
  StatusBanner,
  TextArea,
  Toast,
  Toasts,
  WhoActs,
  type WhoActsProps,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import {
  type KeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from 'react'
import { openEntityUpdate } from '@/app/(espace)/entites/actions'
import { Journey } from '@/components/journey'
import type { SpaceView } from '@/lib/dossier-frame'
import type { ItemView, SectionView } from '@/lib/entity-file'
import { askWaiver, assignItem, replyItem, startReview, type ThreadLine, threadOf } from './actions'
import '../../../tunnel.css'
import './dossier.css'

/** One piece as the page words it, with what the windows need (D1 (suite) v20 points 1 and 4). */
export type Row = ItemView & {
  /** Still to provide or to replace: « À moi » lists it. */
  owed: boolean
  addresseeId: string | null
  /** « Détention et contrôle · attribuée à vous. Réponse attendue avant le 18/12/2026. » */
  threadMeta: string
  badge: { tone: BadgeTone; label: string }
  /**
   * « Fournir » or « Remplacer », a link to the piece on its section's page, where it is
   * deposited (D1 (suite) v29 point 1): never a file picker here. Null where no page is built yet.
   */
  go?: { href: string; label: string; primary: boolean } | null
}

/** `href`: the section's own page, where it is built (INV-62), for who may fill the file. */
export type SectionRow = Omit<SectionView, 'items'> & { items: Row[]; href?: string | null }

export type EntityFileTexts = Record<
  | 'pieces'
  | 'open'
  | 'filter'
  | 'all'
  | 'mineLabel'
  | 'sections'
  | 'mineEmpty'
  | 'mineAll'
  | 'menuAssign'
  | 'menuNa'
  | 'menuNaHint'
  | 'assignTitle'
  | 'assignBody'
  | 'assignLegend'
  | 'assignNote'
  | 'assignCancel'
  | 'assignGo'
  | 'assignDone'
  | 'assignFailed'
  | 'naTitle'
  | 'naBody'
  | 'naLabel'
  | 'naMissing'
  | 'naCountOne'
  | 'naCountOther'
  | 'naSend'
  | 'naFailed'
  | 'threadNone'
  | 'loading'
  | 'first'
  | 'threadReply'
  | 'threadFailed'
  | 'threadSentFailed'
  | 'threadSend'
  | 'retry'
  | 'read'
  | 'orderTitle'
  | 'orderBody'
  | 'naSideTitle'
  | 'naSideBody'
  | 'teamTitle'
  | 'teamBody'
  | 'helpTitle'
  | 'helpBody'
  | 'approvedFoot'
  | 'approvedFailed'
  | 'risk'
  | 'later'
  | 'mobile'
  | 'next'
  | 'handoverTitle'
  | 'handoverBody'
  | 'close',
  string
>

/** Who may be given a piece, already worded (« Paul Estève (vous) », « Président, signataire »). */
export type Assignable = { userId: string; name: string; label: string; role: string }

/** Whether the window is a phone's, where a menu becomes a low sheet (`dialogSheetMedia`). */
function useNarrow() {
  return useSyncExternalStore(
    (change) => {
      const media = window.matchMedia(dialogSheetMedia)
      media.addEventListener('change', change)
      return () => media.removeEventListener('change', change)
    },
    () => window.matchMedia(dialogSheetMedia).matches,
    () => false,
  )
}

/** INV-61 outside an order (D1 (suite) v61, #1214): what the view decides of its foot and banner. */
export type OutsideView = {
  later: string
  /** « Mettre à jour »: `core` opens the entity's update (INV-71's action), then its page. */
  update: { href: string; label: string; holderId: string } | null
  banner: {
    tone: BannerTone
    /** The tone's icon but where the design draws another (v61 1 c: the review's hourglass). */
    icon?: 'hourglass'
    title: string
    body: string
    action: { href: string; label: string } | null
  } | null
  toast: string | null
}

/** `core`'s bound of a reason (`TEXT_MAX`). */
const REASON_MAX = 2000

/**
 * INV-61's step (D1 v269 `DossierEntite`, D1 (suite) v20 `DossierEntiteEtats`): the file's head
 * with « Tout, À moi », its five sections as FoldCards, what waits for the reader open and first,
 * each piece's line; the « … » menu of a piece still to provide (« Attribuer à quelqu'un
 * d'autre », « Non applicable »), « N messages », which opens the piece's thread in a wide window;
 * the aside; the foot's « Continuer », to the commitment once it is open. A file 1vest already
 * validated says so in a banner, and « Continuer » sends the order to 1vest's review first.
 */
export function EntityFileStep({
  id,
  phases,
  at,
  who,
  reader,
  title,
  saved,
  approved,
  head,
  filter,
  mineEmpty,
  nothingLeft,
  sections,
  assignable,
  contact,
  next,
  texts,
  locale,
  space = null,
  outside = null,
}: {
  id: string
  /** The order's phases; none outside an order (INV-71 « Entités », #1176). */
  phases: Phases | null
  at: number
  who: Omit<WhoActsProps, 'band' | 'locale' | 'link' | 'linkAs'> | null
  /** A reader who may not fill the file: why, and who prepares it (v20 point 8). */
  reader: string | null
  title: string
  /** « 15:02 »: the file's last record; null before any. */
  saved: string | null
  approved: { title: string; body: string } | null
  head: {
    done: number
    total: number
    rest?: string
    /** « Holding patrimoniale ou familiale. » */
    note: string | null
    remains: { icon: IconName; count: number; text: string }[]
  }
  /** « Tout, À moi », for who may be given a piece. */
  filter: boolean
  mineEmpty: string
  /** Nothing left to provide in the whole file: « À moi » empty says so with a check. */
  nothingLeft: boolean
  sections: SectionRow[]
  assignable: Assignable[]
  contact?: Parameters<typeof ContactCard>[0]['contact']
  /** « Continuer »; outside an order (INV-71, #1176), none: the foot leads back to `href`. */
  next: { kind: 'go' | 'start' | 'none'; href: string } | { kind: 'locked'; say: string }
  texts: EntityFileTexts
  locale: Locale
  /** Outside an order (#1176): the space's head, where a send lands, the update's way back. */
  space?: SpaceView | null
  /**
   * Outside an order (D1 (suite) v61 1 a to 2, #1214): the foot's way back (« Reprendre plus
   * tard » while something is to resume, else « Revenir aux entités »), « Mettre à jour » once
   * validated, 1vest's banner (a review, a refusal, a correction) and the toast of a section just
   * sent from its page.
   */
  outside?: OutsideView | null
}) {
  const router = useRouter()
  const [view, setView] = useState<'all' | 'mine'>('all')
  const [assigning, setAssigning] = useState<Row | null>(null)
  const [waiving, setWaiving] = useState<Row | null>(null)
  const [reading, setReading] = useState<Row | null>(null)
  const [toast, setToast] = useState<string | null>(outside?.toast ?? null)
  const [starting, start] = useTransition()
  const [opening, open] = useTransition()
  const [startFailed, setStartFailed] = useState(false)

  // « À moi » (v20 point 6): the pieces given to the reader still to provide or to replace; the
  // head keeps the whole file's progress.
  const shown =
    view === 'mine'
      ? sections
          .map((s) => ({ ...s, items: s.items.filter((i) => i.mine && i.owed) }))
          .filter((s) => s.items.length > 0)
      : sections

  const line = (row: Row) => {
    const messages = row.messages && (
      <>
        {row.meta ? ' · ' : ''}
        <button type="button" className="iv-link" onClick={() => setReading(row)}>
          {row.messages}
        </button>
      </>
    )
    return (
      <RequirementItem
        key={row.id}
        icon={row.icon}
        title={row.title}
        state={row.state}
        stateLabel={row.stateLabel}
        assignee={row.assignee ?? undefined}
        meta={
          <>
            <span id={`piece-${row.id}`} className="inv-ef-anchor" />
            {row.meta}
            {messages}
          </>
        }
        detail={row.detail}
        reason={
          row.reason
            ? {
                title: row.reason.title,
                text: row.reason.read ? (
                  <>
                    {row.reason.text}{' '}
                    <button type="button" className="iv-link" onClick={() => setReading(row)}>
                      {texts.read}
                    </button>
                  </>
                ) : (
                  row.reason.text
                ),
              }
            : undefined
        }
        action={
          row.go || row.menu ? (
            <>
              {row.go && (
                <NextLink
                  className={`iv-button iv-button--${row.go.primary ? 'primary' : 'secondary'} iv-button--sm`}
                  href={row.go.href}
                >
                  {row.go.label}
                </NextLink>
              )}
              {row.menu && (
                <ItemMenu
                  row={row}
                  texts={texts}
                  onAssign={() => setAssigning(row)}
                  onWaive={() => setWaiving(row)}
                  locale={locale}
                />
              )}
            </>
          ) : undefined
        }
        locale={locale}
      />
    )
  }

  const main = (
    <div className="inv-stack inv-gap16">
      {reader && (
        <p className="iv-whoacts">
          <Icon name="person" />
          <span className="iv-whoacts__text">{reader}</span>
        </p>
      )}
      <FileHead
        title={<span id="h-pieces">{texts.pieces}</span>}
        filter={
          filter ? (
            <SegmentedControl
              label={texts.filter}
              value={view}
              onChange={setView}
              options={[
                { value: 'all', label: texts.all },
                { value: 'mine', label: texts.mineLabel },
              ]}
            />
          ) : undefined
        }
        done={head.done}
        total={head.total}
        rest={head.rest}
        note={head.note ?? undefined}
        remains={head.remains}
        locale={locale}
      />
      {shown.length === 0 ? (
        <EmptyState
          icon={nothingLeft ? 'check-circle' : 'person'}
          title={texts.mineEmpty}
          headingLevel="h3"
          box
          action={
            <div className="iv-hstack inv-ef-center">
              <Button variant="secondary" onClick={() => setView('all')}>
                {texts.mineAll}
              </Button>
            </div>
          }
        >
          {mineEmpty}
        </EmptyState>
      ) : (
        <FoldCards label={texts.sections}>
          {shown.map((s) => (
            <FoldCard
              key={s.key}
              title={s.title}
              meta={s.meta}
              lead={{ icon: s.icon }}
              state={s.state}
              due={s.due}
              flush
              // « Ouvrir la section » and why it cannot go yet ((suite) v20 point 5); the button
              // only where the section's page is built (#897).
              foot={
                s.href || s.foot ? (
                  <span className="inv-ef-foot">
                    {s.href && (
                      <NextLink
                        className="iv-button iv-button--secondary iv-button--sm"
                        href={s.href}
                      >
                        {texts.open}
                      </NextLink>
                    )}
                    {s.foot && <span className="iv-t-caption iv-muted">{s.foot}</span>}
                  </span>
                ) : undefined
              }
              locale={locale}
            >
              {s.state === 'none' ? null : <Requirements>{s.items.map(line)}</Requirements>}
            </FoldCard>
          ))}
        </FoldCards>
      )}
    </div>
  )

  const side = (
    <>
      {/* Outside an order: nothing to say of the order once validated, no « Non applicable » box
          (v61 1 a, 2). */}
      {!(outside && approved) && (
        <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-ordre">
          <h2 className="iv-t-headline" id="h-ordre">
            {texts.orderTitle}
          </h2>
          <p className="iv-t-footnote">{texts.orderBody}</p>
        </section>
      )}
      {!outside && (
        <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-na">
          <h2 className="iv-t-headline" id="h-na">
            {texts.naSideTitle}
          </h2>
          <p className="iv-t-footnote">{texts.naSideBody}</p>
        </section>
      )}
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-eq">
        <h2 className="iv-t-headline" id="h-eq">
          {texts.teamTitle}
        </h2>
        <p className="iv-t-footnote">{texts.teamBody}</p>
      </section>
      <section className="iv-box inv-stack inv-gap8" aria-labelledby="h-aide">
        <h2 className="iv-t-headline" id="h-aide">
          {texts.helpTitle}
        </h2>
        <p className="iv-t-footnote">{texts.helpBody}</p>
        <ContactCard contact={contact} plain locale={locale} />
      </section>
    </>
  )

  // The foot (v269): « Continuer », to the commitment once it is open, locked with why before; a
  // validated file says « Dossier validé » beside it (v20 state 7).
  const foot: ActionLeft | undefined =
    next.kind === 'locked'
      ? { left: 1, nature: 'points', say: next.say, next: { name: '', href: '#h-pieces' } }
      : approved
        ? { left: 0, nature: 'points', doneSay: texts.approvedFoot }
        : undefined
  // « Voir la première » (v269's band): the first piece left to the reader, in the page's order,
  // its section unfolded.
  // A piece to replace before one to provide, as the band counts them ((suite) v29 1g).
  const owedRows = sections.flatMap((s) => s.items).filter((i) => i.mine && i.owed)
  const firstRow = owedRows.find((i) => i.state === 'refused') ?? owedRows[0] ?? null
  const first = firstRow?.id ?? null
  const toFirst = () => {
    if (!first) return
    const piece = document.getElementById(`piece-${first}`)
    const card = piece?.closest('details')
    if (card) card.open = true
  }
  const go = () => {
    if (next.kind !== 'start') return
    setStartFailed(false)
    start(async () => {
      const result = await startReview(id)
      // Another tab already sent it: the commitment is open all the same.
      if (result.ok || result.status === 409) router.push(next.href)
      else setStartFailed(true)
    })
  }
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
              link={
                who.who === 'me' && first
                  ? firstRow?.go
                    ? // On its section's page, where it is deposited (v29 point 1).
                      { label: texts.first, href: firstRow.go.href }
                    : { label: texts.first, href: `#piece-${first}`, onClick: toFirst }
                  : undefined
              }
              locale={locale}
            />
          )}
        </>
      }
      title={title}
      saved={saved ?? undefined}
      left={foot}
      next={
        next.kind === 'none'
          ? outside?.update
            ? {
                href: outside.update.href,
                label: outside.update.label,
                variant: 'secondary',
                busy: opening,
                // As INV-71's card: the update opened by `core` first (an open one is answered as
                // it is); refused, the file moved on, and the page reads it again.
                onClick: () => {
                  const update = outside.update
                  if (update)
                    open(async () => {
                      const done = await openEntityUpdate(update.holderId)
                      if (done.ok) router.push(update.href)
                      else router.refresh()
                    })
                },
              }
            : undefined
          : next.kind === 'locked'
            ? { href: '#h-pieces', blocked: true, label: texts.next }
            : next.kind === 'start'
              ? { href: next.href, label: texts.next, onClick: go, busy: starting }
              : { href: next.href, label: texts.next }
      }
      // Outside an order, « Reprendre plus tard » alone, back to « Entités » (#1214 point 2).
      {...(next.kind === 'none'
        ? { foot: 'later' as const, laterHref: next.href, laterLabel: outside?.later }
        : {})}
      texts={{
        railTitle: '',
        railLabel: '',
        later: texts.later,
        mobile: texts.mobile,
        next: texts.next,
        handoverTitle: texts.handoverTitle,
        handoverBody: texts.handoverBody,
        close: texts.close,
      }}
      locale={locale}
    >
      <div className="inv-tunnel inv-stack inv-gap24">
        {approved && (
          <StatusBanner tone="success" title={approved.title} wide role="status" locale={locale}>
            {approved.body}
          </StatusBanner>
        )}
        {outside?.banner && (
          <StatusBanner
            tone={outside.banner.tone}
            icon={outside.banner.icon}
            title={outside.banner.title}
            wide
            actions={
              outside.banner.action && (
                <ButtonLink href={outside.banner.action.href} variant="secondary" size="sm">
                  {outside.banner.action.label}
                </ButtonLink>
              )
            }
            locale={locale}
          >
            {outside.banner.body}
          </StatusBanner>
        )}
        {startFailed && (
          <StatusBanner tone="error" wide locale={locale}>
            {texts.approvedFailed}
          </StatusBanner>
        )}
        <PageColumns main={main} side={side} stay />
        {!space && <p className="iv-t-caption iv-muted inv-tunnel-risk">{texts.risk}</p>}
      </div>
      {assigning && (
        <AssignDialog
          id={id}
          row={assigning}
          people={assignable}
          texts={texts}
          onClose={() => setAssigning(null)}
          onDone={(name) => {
            setAssigning(null)
            setToast(fill(texts.assignDone, { name }))
            router.refresh()
          }}
          locale={locale}
        />
      )}
      {waiving && (
        <WaiverDialog
          id={id}
          row={waiving}
          texts={texts}
          onClose={() => setWaiving(null)}
          onDone={() => {
            setWaiving(null)
            router.refresh()
          }}
          locale={locale}
        />
      )}
      {reading && (
        <ThreadDialog
          id={id}
          row={reading}
          texts={texts}
          onClose={() => setReading(null)}
          locale={locale}
        />
      )}
      <Toasts>
        {toast && (
          <Toast icon="check-circle" onClose={() => setToast(null)} locale={locale}>
            {toast}
          </Toast>
        )}
      </Toasts>
    </Journey>
  )
}

/**
 * The « … » of a piece still to provide (v20 point 1): « Attribuer à quelqu'un d'autre » and
 * « Non applicable », with its legend, each where `core` lets the reader act. Arrow keys move
 * between the entries, Escape and Tab close it, the focus goes back to its button.
 */
function ItemMenu({
  row,
  texts,
  onAssign,
  onWaive,
  locale,
}: {
  row: Row
  texts: EntityFileTexts
  onAssign: () => void
  onWaive: () => void
  locale: Locale
}) {
  const [open, setOpen] = useState(false)
  // At 390, the same two entries in a low sheet, titled by the piece (MDossierEntiteEtats 1).
  const sheet = useNarrow()
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  const [at, setAt] = useState<{ top: number; right: number } | null>(null)
  useEffect(() => {
    if (!open || sheet) return
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true })
    const shut = () => setOpen(false)
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', away)
    window.addEventListener('resize', shut)
    window.addEventListener('scroll', shut, true)
    return () => {
      document.removeEventListener('mousedown', away)
      window.removeEventListener('resize', shut)
      window.removeEventListener('scroll', shut, true)
    }
  }, [open, sheet])
  if (!row.menu) return null
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  const items: MenuEntry[] = [
    ...(row.menu.assign
      ? [
          {
            label: texts.menuAssign,
            icon: 'person' as const,
            onSelect: () => {
              setOpen(false)
              onAssign()
            },
          },
        ]
      : []),
    ...(row.menu.waive
      ? [
          {
            label: texts.menuNa,
            icon: 'block' as const,
            hint: texts.menuNaHint,
            onSelect: () => {
              setOpen(false)
              onWaive()
            },
          },
        ]
      : []),
  ]
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) return
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.stopPropagation()
      close()
      return
    }
    const entries = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const from = entries.indexOf(document.activeElement as HTMLElement)
    const to =
      event.key === 'ArrowDown'
        ? (from + 1) % entries.length
        : event.key === 'ArrowUp'
          ? (from - 1 + entries.length) % entries.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? entries.length - 1
              : -1
    if (to < 0) return
    event.preventDefault()
    entries[to]?.focus({ preventScroll: true })
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the menu's keys, on its wrapper
    <div className="inv-ef-menucell" ref={box} onKeyDown={keys}>
      <button
        ref={button}
        type="button"
        className="iv-iconbtn"
        aria-label={row.menu.label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          const r = button.current?.getBoundingClientRect()
          if (r) setAt({ top: r.bottom + 4, right: window.innerWidth - r.right })
          setOpen((o) => !o)
        }}
      >
        <Icon name="more" />
      </button>
      {open && sheet && (
        <BottomSheet open onClose={close} title={row.title} locale={locale}>
          <div className="inv-ef-sheetmenu">
            <Menu label={row.menu.name} items={items} />
          </div>
        </BottomSheet>
      )}
      {open && !sheet && (
        <div
          className="inv-ef-menu"
          id={menuId}
          style={at ? { top: at.top, right: at.right } : undefined}
        >
          <Menu label={row.menu.name} items={items} />
        </div>
      )}
    </div>
  )
}

/**
 * « Attribuer la pièce » (v20 point 1): one person among who may fill the file, the current one
 * ticked at the opening; the button names the choice and stays off while it is the current one.
 */
function AssignDialog({
  id,
  row,
  people,
  texts,
  onClose,
  onDone,
  locale,
}: {
  id: string
  row: Row
  people: Assignable[]
  texts: EntityFileTexts
  onClose: () => void
  onDone: (name: string) => void
  locale: Locale
}) {
  const [chosen, setChosen] = useState(row.addresseeId)
  const [failed, setFailed] = useState(false)
  const [busy, start] = useTransition()
  const person = people.find((p) => p.userId === chosen)
  const name = useId()
  const send = () => {
    if (!person || chosen === row.addresseeId || busy) return
    setFailed(false)
    start(async () => {
      const result = await assignItem(id, row.id, person.userId)
      if (result.ok) onDone(person.name)
      else setFailed(true)
    })
  }
  return (
    <Dialog
      open
      stack
      onClose={onClose}
      title={texts.assignTitle}
      locale={locale}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {texts.assignCancel}
          </Button>
          <Button
            variant="primary"
            disabled={!person || chosen === row.addresseeId}
            aria-busy={busy || undefined}
            onClick={send}
          >
            {fill(texts.assignGo, { name: person?.name ?? '' })}
          </Button>
        </>
      }
    >
      {failed && (
        <StatusBanner tone="error" locale={locale}>
          {texts.assignFailed}
        </StatusBanner>
      )}
      <p className="iv-t-body inv-flat">{fill(texts.assignBody, { title: row.title })}</p>
      <RadioCards legend={<span className="iv-sr">{texts.assignLegend}</span>}>
        {people.map((p) => (
          <RadioCard
            key={p.userId}
            name={name}
            label={p.label}
            description={p.role}
            checked={chosen === p.userId}
            onChange={() => setChosen(p.userId)}
          />
        ))}
      </RadioCards>
      <p className="iv-t-caption iv-muted inv-flat">{texts.assignNote}</p>
    </Dialog>
  )
}

/**
 * « Cette pièce ne vous concerne pas ? » (v20 point 1): the reason, required and said at the click
 * with the focus on the field, 2 000 characters at most, counted, with dictation.
 */
function WaiverDialog({
  id,
  row,
  texts,
  onClose,
  onDone,
  locale,
}: {
  id: string
  row: Row
  texts: EntityFileTexts
  onClose: () => void
  onDone: () => void
  locale: Locale
}) {
  const [reason, setReason] = useState('')
  const [missing, setMissing] = useState(false)
  const [failed, setFailed] = useState(false)
  const [busy, start] = useTransition()
  const field = useId()
  const n = reason.length
  const send = () => {
    if (busy) return
    if (!reason.trim()) {
      setMissing(true)
      document.getElementById(field)?.focus()
      return
    }
    setMissing(false)
    setFailed(false)
    start(async () => {
      const result = await askWaiver(id, row.id, reason)
      if (result.ok) return onDone()
      if (result.fields?.reason === 'required') {
        setMissing(true)
        return
      }
      setFailed(true)
    })
  }
  return (
    <Dialog
      open
      stack
      onClose={onClose}
      title={texts.naTitle}
      locale={locale}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {texts.assignCancel}
          </Button>
          <Button variant="primary" aria-busy={busy || undefined} onClick={send}>
            {texts.naSend}
          </Button>
        </>
      }
    >
      {failed && (
        <StatusBanner tone="error" locale={locale}>
          {texts.naFailed}
        </StatusBanner>
      )}
      <p className="iv-t-body inv-flat">{fill(texts.naBody, { title: row.title })}</p>
      <TextArea
        id={field}
        label={texts.naLabel}
        value={reason}
        onChange={(next) => {
          setReason(next.slice(0, REASON_MAX))
          if (missing && next.trim()) setMissing(false)
        }}
        maxLength={REASON_MAX}
        rows={4}
        error={missing ? texts.naMissing : undefined}
        keepHelp
        // « 0 caractère », « 1 caractère » in French; « 1 character » alone in English.
        help={fill((locale === 'fr' ? n < 2 : n === 1) ? texts.naCountOne : texts.naCountOther, {
          n: new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR').format(n),
        })}
        locale={locale}
      />
    </Dialog>
  )
}

/**
 * The piece's thread (v20 point 4): a wide window (a sheet on a phone), the piece's state, its
 * section and person, the messages, and « Votre réponse » only where 1vest asked something;
 * else a note says where the answer will come.
 */
function ThreadDialog({
  id,
  row,
  texts,
  onClose,
  locale,
}: {
  id: string
  row: Row
  texts: EntityFileTexts
  onClose: () => void
  locale: Locale
}) {
  const [thread, setThread] = useState<{ lines: ThreadLine[]; canWrite: boolean } | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [reply, setReply] = useState('')
  const [sendFailed, setSendFailed] = useState(false)
  const [sending, start] = useTransition()
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    // A new round (a retry, a reply sent) reads the thread again.
    if (round > 0) setState('loading')
    void threadOf(row.id)
      .then((t) => {
        if (!live) return
        setThread(t)
        setState(t ? 'ready' : 'failed')
      })
      .catch(() => live && setState('failed'))
    return () => {
      live = false
    }
  }, [row.id, round])
  const send = () => {
    const text = reply.trim()
    if (!text || sending) return
    setSendFailed(false)
    start(async () => {
      const result = await replyItem(id, row.id, text)
      if (!result.ok) return setSendFailed(true)
      setReply('')
      setRound((r) => r + 1)
    })
  }
  const writable = Boolean(thread?.canWrite && row.canWrite)
  return (
    <Dialog open wide stack onClose={onClose} title={row.title} actions={null} locale={locale}>
      <div className="inv-ef-threadhead">
        <Badge tone={row.badge.tone}>{row.badge.label}</Badge>
        <span className="iv-thread__meta">{row.threadMeta}</span>
      </div>
      {state === 'failed' ? (
        <StatusBanner
          tone="error"
          locale={locale}
          actions={
            <Button variant="secondary" size="sm" onClick={() => setRound((r) => r + 1)}>
              {texts.retry}
            </Button>
          }
        >
          {texts.threadFailed}
        </StatusBanner>
      ) : (
        <section
          className="iv-thread inv-ef-thread"
          aria-label={row.title}
          aria-busy={state === 'loading' || undefined}
        >
          {state === 'loading' && !thread && <Spinner label={texts.loading} />}
          <ol className="iv-msgs">
            {(thread?.lines ?? []).map((m) => (
              <li key={m.id} className={m.mine ? 'iv-msg iv-msg--mine' : 'iv-msg'}>
                {!m.mine && <Avatar name={m.who} initials={m.initials} size="sm" decorative />}
                <span className="iv-msg__who">
                  {m.who} <time dateTime={m.dateTime}>{m.time}</time>
                </span>
                <div className="iv-msg__body">{m.body}</div>
              </li>
            ))}
          </ol>
          {state === 'ready' &&
            (writable ? (
              <div className="iv-composer">
                <TextArea
                  label={texts.threadReply}
                  rows={1}
                  grow
                  value={reply}
                  onChange={setReply}
                  maxLength={REASON_MAX}
                  error={sendFailed ? texts.threadSentFailed : undefined}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
                    event.preventDefault()
                    send()
                  }}
                  locale={locale}
                />
                <IconButton
                  icon="send"
                  variant="filled"
                  label={texts.threadSend}
                  aria-busy={sending || undefined}
                  onClick={send}
                />
              </div>
            ) : (
              <p className="iv-thread__closed">
                <Icon name="info" />
                <span>{texts.threadNone}</span>
              </p>
            ))}
        </section>
      )}
    </Dialog>
  )
}
