'use client'

import {
  Children,
  type CSSProperties,
  cloneElement,
  createContext,
  Fragment,
  isValidElement,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { createPortal } from 'react-dom'
import { cx, fill, Icon, pluralForm, tx, type WithLocale } from '../core'
import {
  dialogSheetMedia,
  firstMatch,
  freeKey,
  helpDialogMedia,
  initials,
  type RowGuard,
  searchGlossary,
} from '../helpers'
import type { IconName } from '../icons'
import {
  companionShown,
  InDialog,
  onTop,
  trapTab,
  useBackCloses,
  useLeaving,
  useMedia,
  useModal,
  useModalLayer,
} from '../layer'
import { type Unsaved, useUnsavedQuestion } from '../unsaved'
import { Button, IconButton } from './actions'
import { FormActions, type FormSubmit } from './formactions'

export type BannerTone = 'info' | 'success' | 'warning' | 'error' | 'offline'

const bannerIcon: Record<BannerTone, IconName> = {
  info: 'info',
  success: 'check-circle',
  warning: 'warning',
  error: 'error',
  offline: 'wifi-off',
}

/**
 * StatusBanner: a message about the page, kept on screen. `error` is an `alert`, the others a
 * polite `status`. `full` (kit addition, asked by D3) spans the whole content column. `actions`
 * (D0 v23) close the text: one primary at most and one secondary, small buttons or links in
 * their form (`ButtonLink size="sm"`); a link inside the sentence stays in `children`. `icon`
 * (kit addition, asked by D1 v176 `SuiviASigner`) names another icon than the tone's. `role`
 * (kit addition, #764, D2 v167 and v169) replaces the tone's: `note` for a warning whose text
 * changes as a form is filled, `alert` for a refusal in a dialog.
 */
export function StatusBanner({
  tone = 'info',
  icon,
  title,
  children,
  actions,
  onDismiss,
  full,
  wide,
  className,
  role,
  locale,
}: {
  tone?: BannerTone
  /** The tone's icon by default; another one where the design draws it (D2 PAR-24, « edit »). */
  icon?: IconName
  title?: ReactNode
  children?: ReactNode
  actions?: ReactNode
  /** Shows a close button (`ui.banner.dismiss`). */
  onDismiss?: () => void
  full?: boolean
  /** Follows the width of its container, with no maximum width (D0 v14 `.iv-wide`). */
  wide?: boolean
  className?: string
  /** The tone's role by default: `alert` for `error`, `status` otherwise. */
  role?: 'status' | 'alert' | 'note'
} & WithLocale) {
  return (
    <div
      className={cx(
        'iv-banner',
        tone !== 'info' && `iv-banner--${tone}`,
        full && 'iv-banner--full',
        wide && 'iv-wide',
        className,
      )}
      role={role ?? (tone === 'error' ? 'alert' : 'status')}
    >
      <Icon name={icon ?? bannerIcon[tone]} />
      <div className="iv-banner__body">
        {title && <b>{title}</b>}
        {children}
        {actions && <div className="iv-banner__actions">{actions}</div>}
      </div>
      {onDismiss && (
        <IconButton
          icon="close"
          size="sm"
          label={tx('ui.banner.dismiss', locale)}
          onClick={onDismiss}
        />
      )}
    </div>
  )
}

// Inside Toasts, the region is the live one: the toast does not announce itself a second time.
const InToasts = createContext(false)

/**
 * Toasts (D0 v50): the region of the toasts, `div.iv-toasts`, fixed at the bottom of the window,
 * centred, 24 px from the edge on a computer and 16 px on a phone. It is in the page from its
 * first mount (`role="status"`), so a toast put in it is announced; it shows one toast at a time,
 * the last one it is given. Over an action bar or a tab bar pinned at the bottom, it rises by
 * `lift` (`--iv-toast-lift`). The region is drawn in its own layer at the end of the nearest
 * `.iv-app` (`[data-iv-toasts]`), which an open modal leaves outside the page it makes inert: a
 * toast raised under a Dialog or a SidePanel is still read, and shows over the scrim.
 *
 * D0 v52: the region sits over what stays at the bottom, `--iv-toast-lift` or else
 * `--iv-sticky-bottom` (PageColumns' variable). While an AssistantCompanion is shown, it takes
 * `.iv-toasts--beside` by itself: bottom left on a computer, at the top on a phone, never over
 * the assistant's field.
 */
export function Toasts({ children, lift }: { children?: ReactNode; lift?: string }) {
  const anchor = useRef<HTMLSpanElement>(null)
  const [layer, setLayer] = useState<HTMLElement | null>(null)
  const beside = useSyncExternalStore(companionShown.subscribe, companionShown.get, () => false)
  useLayoutEffect(() => {
    const root = anchor.current?.closest<HTMLElement>('.iv-app') ?? document.body
    let found = root.querySelector<HTMLElement>(':scope > [data-iv-toasts]')
    if (!found) {
      found = document.createElement('div')
      found.setAttribute('data-iv-toasts', '')
      root.append(found)
    }
    setLayer(found)
  }, [])
  if (!layer) return <span hidden ref={anchor} />
  return createPortal(
    <div
      className={cx('iv-toasts', beside && 'iv-toasts--beside')}
      role="status"
      style={lift ? ({ '--iv-toast-lift': lift } as CSSProperties) : undefined}
    >
      {/* One toast at a time (D0 v50): the last one given replaces the others. */}
      <InToasts.Provider value={true}>{Children.toArray(children).slice(-1)}</InToasts.Provider>
    </div>,
    layer,
  )
}

/**
 * Toast: a short confirmation, one at a time, with at most one action, only when nothing is to be
 * read after it (« Lien copié. », « Code copié. »); otherwise a StatusBanner in the page. In a
 * Toasts region (D0 v50), the region announces it.
 *
 * A status that changed while the person browses (D0 v52): `title` says what happened
 * (« Votre souscription est validée »), `children` is then the line under it, when it serves
 * (« Les instructions de paiement sont disponibles. »), with the action « Voir » and « Fermer ».
 * A toast with an action stays until it is opened or closed. Its words are the notification's:
 * no amount, no fund name, no document name; the same news is in the notifications and on the
 * screen concerned.
 */
export function Toast({
  children,
  title,
  icon,
  action,
  onClose,
  urgent,
  locale,
}: (
  | {
      /** What happened, in bold; `children` is then the line under it. */
      title: ReactNode
      children?: ReactNode
    }
  | { title?: undefined; children: ReactNode }
) & {
  icon?: IconName
  action?: { label: string; onClick: () => void }
  onClose?: () => void
  /**
   * A failure the person must hear at once (D1 (suite) v43 `PersonnesRetraitSuite` 3 b, « La
   * fiche … n'a pas été remise au dossier. »): `role="alert"`, even in a Toasts region.
   */
  urgent?: boolean
} & WithLocale) {
  const inRegion = useContext(InToasts)
  return (
    <div className="iv-toast" role={urgent ? 'alert' : inRegion ? undefined : 'status'}>
      {icon && <Icon name={icon} size="sm" />}
      <span className="iv-toast__msg">
        {title ? (
          <>
            <b>{title}</b>
            {children && <span>{children}</span>}
          </>
        ) : (
          children
        )}
      </span>
      {action && (
        <button type="button" className="iv-toast__action" onClick={action.onClick}>
          {action.label}
        </button>
      )}
      {/* With an action, « Fermer » too (D0 v52): the toast stays until one of the two. */}
      {onClose && (
        <IconButton icon="close" size="sm" label={tx('ui.close', locale)} onClick={onClose} />
      )}
    </div>
  )
}

/**
 * A Dialog's actions, one by one, in their order; a sheet shows them reversed, the primary first
 * (D3 v109 `BO-21-papier-enregistrer-390`, D2 `PAR-33-papier`): a Dialog's row reads « cancel »
 * then the action, a sheet's foot the action then « cancel », in the document as on the screen
 * (the focus follows what is seen). Fragments are opened, so that `<>Annuler, Enregistrer</>`
 * reads as two actions; each keeps one key in both forms, so turning the phone moves the buttons
 * rather than drawing them anew.
 */
function actionList(actions: ReactNode, sheet: boolean): ReactNode[] {
  const flat = (node: ReactNode, prefix: string): ReactNode[] =>
    Children.toArray(node).flatMap((child) =>
      isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment
        ? flat(child.props.children, `${prefix}${String(child.key)}/`)
        : isValidElement(child)
          ? [cloneElement(child as ReactElement, { key: `${prefix}${String(child.key)}` })]
          : [child],
    )
  const list = flat(actions, '')
  return sheet ? list.reverse() : list
}

/**
 * Dialog: a decision that interrupts. Title and text tie to the dialog; the actions read
 * « cancel » then the action (a sheet, under 600 px, puts the action first). `wide` (D0 v23) takes 640 px for content (a form, a list): its head
 * holds the title and « Fermer », its body the content, and the actions close it.
 *
 * Grown (D0 v35): a DocumentViewer in a wide Dialog has « Plein écran », which grows the Dialog
 * (`.iv-dialog--full` on it, `.iv-scrim--viewer` on its scrim) rather than open a second modal:
 * it takes the whole window, over the demonstration banner, its head and its actions keep their
 * place and stay active, the body and the viewer's pages grow. « Quitter le plein écran » brings
 * it back to its size; Escape first brings it back, a second Escape closes. Closed while grown, it
 * fades out (`.is-leaving`). Under 600 px a wide Dialog is already a full-screen sheet: no button.
 *
 * Stacked body (D0 v39, `stack`): when a wide Dialog's body holds several blocks (a sentence,
 * fields, a group of radio buttons, a KeyValue, a note), they stack 16 px apart; fields take the
 * full width, two short ones go side by side in a FieldGrid, and a `fieldset` loses its frame, its
 * `legend` read as a field's label. Beyond six fields, the entry leaves the Dialog for a page or a
 * SidePanel. A Dialog around a viewer is a preview (« Aperçu du document »): reading before a
 * signature opens the DocumentViewer in reading required instead.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  actions,
  wide,
  stack,
  role = 'dialog',
  unsaved,
  profiles,
  note,
  phoneSheet,
  className,
  locale,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children?: ReactNode
  /** The actions; none (`null`) for a window closed by « Fermer » alone (D0 v120's video). */
  actions: ReactNode
  /** A variant of the box at desk width (`iv-dialog--video`, `iv-journeyend`, D0 v120). */
  className?: string
  /**
   * A short form at its 440 px with a head and « Fermer », which a phone shows as a sheet from
   * the bottom, to its content (D1 v222 `ProfilEmail`, `MProfilEmail`); its body stacks.
   */
  phoneSheet?: boolean
  /**
   * A wide Dialog's line above its actions, out of the scrolling body (D2 PAR-33-papier): why the
   * primary action is off. At the end of the actions' row, in the sheet's foot on a phone.
   */
  note?: ReactNode
  wide?: boolean
  /**
   * « Changer de profil » (D0 v99, with `wide`): 880 px at desk width, its body scrolls under a
   * fixed head and action; a full-screen sheet on a phone. The current profile takes the focus.
   */
  profiles?: boolean
  /** A wide Dialog's body that stacks several blocks (D0 v39); with `wide` only, as the guide
   * defines it (the 440 px confirmation has a single sentence). */
  stack?: boolean
  /** `alertdialog` for a destructive confirmation. */
  role?: 'dialog' | 'alertdialog'
  /**
   * A form's entry not saved (D0 v74): Escape, « Fermer » and the scrim ask « Enregistrer vos
   * modifications ? » first. The actions are the screen's: its « Annuler » drops and closes.
   */
  unsaved?: Unsaved
} & WithLocale) {
  const id = useId()
  const layer = useModalLayer(open)
  const { ask, question } = useUnsavedQuestion(unsaved, open, locale)
  const now = useRef(onClose)
  now.current = onClose
  const close = () => ask(() => now.current())
  const phone = useMedia(dialogSheetMedia)
  // Below 600 px a wide Dialog is a full-screen sheet. Both forms keep the same tree (the same
  // elements, only their classes change), so a phone turned while it is open keeps what was
  // typed and where the focus was.
  const sheet = Boolean((wide || phoneSheet) && phone)
  const headed = wide || phoneSheet
  const [full, setFull] = useState(false)
  const grown = full && !sheet
  // Grown, Escape and a click on the scrim bring it back to its size; « Fermer » closes it.
  const dismiss = grown ? () => setFull(false) : close
  const ref = useModal(
    layer.ready,
    dismiss,
    layer.scrim,
    profiles
      ? '.iv-persona[aria-current="true"], .iv-entry-person[aria-current="true"]'
      : undefined,
  )
  const leave = useLeaving(open, ref, grown)
  // Closing, it keeps its form for its fade: a viewer that goes with the body does not shrink it
  // (the leave would lose its animation and wait 400 ms for nothing).
  const openNow = useRef(open)
  openNow.current = open
  const resize = useCallback((value: boolean) => {
    if (openNow.current) setFull(value)
  }, [])
  // Opened again, even during its fade, it opens at its size; a sheet does not grow.
  const [opened, setOpened] = useState(open)
  if (opened !== open) setOpened(open)
  if (full && ((open && !opened) || sheet)) setFull(false)
  if (!leave.shown) return question || null
  const inDialog = { full: grown, setFull: wide && !sheet ? resize : undefined }
  return (
    <>
      {layer.place(
        // biome-ignore lint/a11y/noStaticElementInteractions: a click on the scrim closes, beside Escape and the close button
        <div
          ref={layer.scrim}
          className={cx(
            'iv-scrim',
            sheet && 'iv-scrim--sheet',
            'iv-scrim--modal',
            grown && 'iv-scrim--viewer',
          )}
          inert={leave.leaving || undefined}
          onMouseDown={(event) => event.target === event.currentTarget && dismiss()}
        >
          {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role is dialog or alertdialog, both modal */}
          <div
            ref={ref}
            className={
              sheet
                ? cx('iv-sheet', wide && 'iv-sheet--full', profiles && 'iv-sheet--profiles')
                : cx(
                    'iv-dialog',
                    wide && 'iv-dialog--wide',
                    profiles && 'iv-dialog--profiles',
                    grown && 'iv-dialog--full',
                    grown && (leave.leaving ? 'is-leaving' : 'is-entering'),
                    className,
                  )
            }
            role={role}
            aria-modal="true"
            aria-labelledby={`${id}-t`}
            aria-describedby={children && !headed ? `${id}-d` : undefined}
            tabIndex={-1}
          >
            {headed ? (
              <>
                <div className={sheet ? 'iv-sheet__head' : 'iv-dialog__head'}>
                  <h2 className={sheet ? 'iv-t-title-3' : undefined} id={`${id}-t`}>
                    {title}
                  </h2>
                  <IconButton icon="close" label={tx('ui.close', locale)} onClick={close} />
                </div>
                {children && (
                  <div
                    className={cx(
                      sheet ? 'iv-sheet__body' : 'iv-dialog__body',
                      (stack || phoneSheet) && 'iv-dialog__body--stack',
                    )}
                  >
                    <InDialog.Provider value={inDialog}>{children}</InDialog.Provider>
                  </div>
                )}
              </>
            ) : (
              <>
                <h2 id={`${id}-t`}>{title}</h2>
                {children && (
                  <div id={`${id}-d`}>
                    <InDialog.Provider value={inDialog}>{children}</InDialog.Provider>
                  </div>
                )}
              </>
            )}
            {note && !sheet && <p className="iv-t-footnote iv-muted iv-dialog__note">{note}</p>}
            {(actions !== null || (note && sheet)) && (
              <div className={sheet ? 'iv-sheet__foot' : 'iv-dialog__actions'}>
                {note && sheet && <p className="iv-t-footnote iv-muted iv-dialog__note">{note}</p>}
                {actionList(actions, sheet)}
              </div>
            )}
          </div>
        </div>,
      )}
      {question}
    </>
  )
}

/**
 * BottomSheet: a short choice or form from the bottom of a phone screen. `full` takes the whole
 * screen, its content scrolls between the head and `footer` (D0 v14). `persistent` is the rarer
 * non-modal bar: no scrim, no head, the page stays usable; `title` names the region and the
 * children (a status, one action) sit in its bar. The sheet places it at the bottom of its
 * nearest positioned container (`position: absolute`): put it in the screen's frame.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'partial',
  persistent,
  unsaved,
  guard,
  bare = false,
  className,
  locale,
}: {
  open: boolean
  onClose: () => void
  /** The sheet's name: its head's title, or, `bare`, its `aria-label`. */
  title: string
  children: ReactNode
  /** The actions under the content (« Afficher 12 documents », « Réinitialiser »). */
  footer?: ReactNode
  /** `partial` (to its content, under 40 px of scrim at least; beyond, it scrolls) or `full` (the whole window). */
  size?: 'partial' | 'full'
  persistent?: boolean
  /**
   * A form's entry not saved (D0 v74): Escape, « Fermer » and the scrim ask « Enregistrer vos
   * modifications ? » first. The footer is the screen's: its « Annuler » drops and closes. The
   * handle is a mark only, with no gesture (D0 v75).
   */
  unsaved?: Unsaved
  /**
   * Filled while open with the question about an unsaved entry, for the screen's own moves (a
   * client after or before, from the sheet's content), as RowPanel's (`throughGuard`).
   */
  guard?: RowGuard
  /**
   * With `size="full"` only: a sheet whose content carries its own head and close (the docked
   * ChatPanel, D3 v150 `BO-46-copilote-390`). No head, no body wrapper; `title` names the dialog.
   * The same layer, focus trap, Escape and scrim.
   */
  bare?: boolean
  /** On `.iv-sheet`, for a screen's own variant (`.bo-sheet--chat`). */
  className?: string
} & WithLocale) {
  const id = useId()
  const layer = useModalLayer(open && !persistent)
  const { ask, question } = useUnsavedQuestion(unsaved, open, locale)
  const now = useRef(onClose)
  now.current = onClose
  const close = useCallback(() => ask(() => now.current()), [ask])
  useEffect(() => {
    if (!open || !guard) return
    guard.current = ask
    return () => {
      if (guard.current === ask) guard.current = null
    }
  }, [open, guard, ask])
  const ref = useModal(layer.ready, close, layer.scrim)
  if (!open) return question || null
  if (persistent)
    return (
      // biome-ignore lint/a11y/useSemanticElements: D0 draws the persistent sheet as a named region
      <div className="iv-sheet iv-sheet--persistent" role="region" aria-label={title}>
        <div className="iv-sheet__bar">{children}</div>
      </div>
    )
  const full = size === 'full'
  const plain = bare && full
  return (
    <>
      {layer.place(
        // biome-ignore lint/a11y/noStaticElementInteractions: a click on the scrim closes, beside Escape and the close button
        <div
          ref={layer.scrim}
          className="iv-scrim iv-scrim--sheet iv-scrim--modal"
          onMouseDown={(event) => event.target === event.currentTarget && close()}
        >
          <div
            ref={ref}
            className={cx('iv-sheet', full && 'iv-sheet--full', className)}
            role="dialog"
            aria-modal="true"
            {...(plain ? { 'aria-label': title } : { 'aria-labelledby': id })}
            tabIndex={-1}
          >
            {!full && <span className="iv-sheet__handle" aria-hidden="true" />}
            {!plain && (
              <div className="iv-sheet__head">
                <h2 className="iv-t-title-3" id={id}>
                  {title}
                </h2>
                <IconButton icon="close" label={tx('ui.close', locale)} onClick={close} />
              </div>
            )}
            {plain ? children : full ? <div className="iv-sheet__body">{children}</div> : children}
            {footer && <div className="iv-sheet__foot">{footer}</div>}
          </div>
        </div>,
      )}
      {question}
    </>
  )
}

// ---------- HelpPanel ----------

/**
 * Set by WithHelp: when the help is in a Dialog or a sheet, `titleId` names it by the help's title;
 * `opener` is the link that opened the help, kept while the help moves between places; `moving`
 * is set while the help leaves the page for a Dialog or a sheet, or comes back: the panel that
 * leaves does not give the focus back to the link, the one that arrives takes it.
 */
const HelpPlace = createContext<{
  titleId: string | null
  opener: { current: HTMLElement | null }
  moving: { current: boolean }
} | null>(null)

/**
 * HelpPanel (D0 v23, v27, INV-44, INV-65): help for a hard step, without leaving the entry: beside
 * it from 1 024 px, in a Dialog from 600 to 1 024 px, in a sheet below (WithHelp places it). One
 * section per topic, a question and a short answer; `target` is the topic the link that opened it
 * answers, marked and given the focus (its heading) when it opens; Escape and « Fermer l'aide »
 * close it, and the focus goes back to the link. Its texts are CMS contents.
 */
export function HelpPanel({
  title,
  topics,
  target,
  onClose,
  onAssistant,
  note,
  locale,
}: {
  title: ReactNode
  /**
   * A line in the foot where the help sends to no assistant (D1 INV-44: « Cette aide vous
   * informe. Elle ne conclut pas à votre place… »).
   */
  note?: ReactNode
  /** `id` is the section's id, which the HelpLink that answers it controls. */
  topics: { id: string; title: ReactNode; children: ReactNode }[]
  target?: string
  onClose: () => void
  /** « Vous ne trouvez pas ? » and « Demander à l'assistante » in the foot. */
  onAssistant?: () => void
} & WithLocale) {
  const own = useId()
  const place = useContext(HelpPlace)
  const titleId = place?.titleId ?? own
  const ref = useRef<HTMLElement>(null)
  const kept = useRef(place)
  useEffect(() => {
    const node = ref.current
    const moving = kept.current?.moving
    if (moving) moving.current = false
    const opener =
      kept.current?.opener.current ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    return () => {
      if (moving?.current) return
      const active = document.activeElement
      const lost = !active || active === document.body || Boolean(node?.contains(active))
      if (lost && opener?.isConnected) opener.focus()
    }
  }, [])
  useEffect(() => {
    const heading = target
      ? ref.current?.querySelector<HTMLElement>(`[id="${CSS.escape(target)}"] h4`)
      : ref.current?.querySelector<HTMLElement>('.iv-help__title')
    heading?.focus()
  }, [target])
  return (
    <aside
      className="iv-help"
      aria-labelledby={titleId}
      ref={ref}
      onKeyDown={(event) => {
        // A Dialog opened from the help is drawn elsewhere, but its keys bubble here through
        // React: that one answers its own Escape.
        if (event.key !== 'Escape' || !ref.current?.contains(event.target as Node)) return
        event.stopPropagation()
        onClose()
      }}
    >
      <div className="iv-help__head">
        <Icon name="help" />
        <h3 className="iv-help__title" id={titleId} tabIndex={-1}>
          {title}
        </h3>
        <IconButton icon="close" label={tx('ui.help.close', locale)} onClick={onClose} />
      </div>
      <div className="iv-help__body">
        {topics.map((topic) => (
          <section
            key={topic.id}
            id={topic.id}
            className={topic.id === target ? 'is-target' : undefined}
          >
            <h4 tabIndex={-1}>{topic.title}</h4>
            {topic.children}
          </section>
        ))}
      </div>
      {note && !onAssistant && (
        <div className="iv-help__foot">
          <span>{note}</span>
        </div>
      )}
      {onAssistant && (
        <div className="iv-help__foot">
          <span>{tx('ui.help.notfound', locale)}</span>
          <Button variant="tertiary" size="sm" icon="assistant" onClick={onAssistant}>
            {tx('ui.help.assistant', locale)}
          </Button>
        </div>
      )}
    </aside>
  )
}

/**
 * HelpLink: the link that opens HelpPanel, a small tertiary button with the help icon, under the
 * field it is about. `controls` is the id of the topic it answers.
 */
export function HelpLink({
  children,
  open,
  controls,
  onClick,
}: {
  children: ReactNode
  open: boolean
  controls: string
  onClick: () => void
}) {
  return (
    <Button
      variant="tertiary"
      size="sm"
      icon="help"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

/**
 * WithHelp: a step and its HelpPanel (D0 v27), with one breakpoint at 1 024 px. From 1 024 px the
 * help sits beside the step (320 px, not modal: the entry goes on); from 600 to 1 024 px it leaves
 * the page for a modal Dialog, below 600 px (or with `sheet`: the mobile app, where help always
 * opens in a sheet) for a modal sheet: Tab stays in it, Escape and the scrim close it. The step
 * keeps its element in every place, so what was typed stays; the sheet's grid has two columns
 * only while the help is its direct child. When the width crosses a breakpoint with the help
 * open, the help moves and keeps the focus, and closing it still gives the focus back to the link
 * that opened it.
 */
export function WithHelp({
  children,
  help,
  onClose,
  sheet,
}: {
  children: ReactNode
  /** The open HelpPanel, or nothing while it is closed. */
  help?: ReactNode
  onClose: () => void
  sheet?: boolean
}) {
  const medium = useMedia(helpDialogMedia)
  const small = useMedia(dialogSheetMedia)
  const titleId = useId()
  const open = help != null && help !== false
  const place = !open ? 'none' : sheet || small ? 'sheet' : medium ? 'dialog' : 'beside'
  const modal = place === 'sheet' || place === 'dialog'
  // The link that opened the help, taken as it opens (after the commit, before the help moves the
  // focus in its own effect): the help gives the focus back to it, even after it has moved between
  // the page, a Dialog and a sheet.
  const opener = useRef<HTMLElement | null>(null)
  const moving = useRef(false)
  // From 'none': a WithHelp that mounts with the help open takes its opener too.
  const last = useRef<typeof place>('none')
  useLayoutEffect(() => {
    const was = last.current
    last.current = place
    if (was === 'none' && place !== 'none')
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // Between the page and a modal the panel is mounted anew; between a Dialog and a sheet it is
    // kept, and so is its focus.
    else if (was !== 'none' && place !== 'none' && (was === 'beside') !== (place === 'beside'))
      moving.current = true
  }, [place])
  // After the opener is taken: the layer turns the page inert.
  const layer = useModalLayer(modal, false)
  const scrim = layer.scrim
  const modalRef = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  // While the help is modal, its keys hold wherever the focus is: Escape closes it, and Tab comes
  // back into it. Listened to in the capture phase, so that it comes before a modal around it
  // (a Dialog), whatever opened first; that modal then finds the key taken (`defaultPrevented`).
  // With the focus in the help, its own Escape closes it.
  useEffect(() => {
    if (!modal) return
    const onKey = (event: KeyboardEvent) => {
      // A modal opened from inside the help (or over it) answers its own keys.
      if (!onTop(scrim.current)) return
      if (event.key === 'Escape') {
        if (modalRef.current?.contains(event.target as Node)) return
        event.preventDefault()
        close.current()
      } else if (event.key === 'Tab') trapTab(event, modalRef.current)
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [modal, scrim])
  return (
    <>
      <div className="iv-withhelp">
        {children}
        {place === 'beside' && (
          <HelpPlace.Provider value={{ titleId: null, opener, moving }}>{help}</HelpPlace.Provider>
        )}
      </div>
      {modal &&
        layer.place(
          // biome-ignore lint/a11y/noStaticElementInteractions: a click on the scrim closes, beside Escape and « Fermer l'aide »
          <div
            ref={layer.scrim}
            className={cx('iv-scrim', place === 'sheet' && 'iv-scrim--sheet', 'iv-scrim--modal')}
            onMouseDown={(event) => event.target === event.currentTarget && onClose()}
          >
            <div
              className={place === 'sheet' ? 'iv-sheet' : 'iv-dialog'}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              ref={modalRef}
            >
              {place === 'sheet' && <span className="iv-sheet__handle" aria-hidden="true" />}
              <HelpPlace.Provider value={{ titleId, opener, moving }}>{help}</HelpPlace.Provider>
            </div>
          </div>,
        )}
    </>
  )
}

/**
 * Progress: a bar with its value, or indeterminate when `value` is left out. When it ends the
 * caller replaces it with its success message; `error` keeps the bar, in the error colour, with
 * the message (the rotating variant is Spinner).
 */
export function Progress({
  label,
  value,
  error,
  onRetry,
  locale,
}: {
  label: ReactNode
  value?: number
  /** It failed (D0 v14): the bar turns to the error colour and this line says why. */
  error?: ReactNode
  /** With `error`: « Réessayer » under the line. */
  onRetry?: () => void
} & WithLocale) {
  const id = useId()
  const known = value !== undefined
  return (
    <div className="iv-vstack">
      <span className="iv-t-subhead" id={id}>
        {label}
      </span>
      <div
        className={cx(
          'iv-progress',
          !known && 'iv-progress--indeterminate',
          error ? 'iv-progress--error' : undefined,
        )}
        role="progressbar"
        aria-labelledby={id}
        aria-describedby={error ? `${id}-e` : undefined}
        aria-valuemin={known ? 0 : undefined}
        aria-valuemax={known ? 100 : undefined}
        aria-valuenow={known ? Math.round(value) : undefined}
      >
        <span style={known ? { width: `${Math.max(0, Math.min(100, value))}%` } : undefined} />
      </div>
      {error && (
        <p className="iv-field__error" id={`${id}-e`} role="alert">
          {error}
        </p>
      )}
      {error && onRetry && (
        <div>
          <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
            {tx('ui.retry', locale)}
          </Button>
        </div>
      )}
    </div>
  )
}

/** Spinner: a wait under two seconds; named for assistive technologies. */
export function Spinner({ label }: { label: string }) {
  return <output className="iv-spinner" aria-label={label} />
}

/** Skeleton: the shape of content still loading; the busy container carries the name. */
export function Skeleton({
  width = '100%',
  height = 14,
  round,
}: {
  width?: string | number
  height?: string | number
  round?: boolean
}) {
  return (
    <span
      className="iv-skeleton"
      style={{ width, height, ...(round ? { borderRadius: '50%' } : {}) }}
      aria-hidden="true"
    />
  )
}

/** A list of skeleton rows, as the design system draws a loading list. */
export function SkeletonList({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's list container is a div
    <div className="iv-list" role="group" aria-busy="true" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
        <div className="iv-listitem" key={i}>
          <Skeleton width={40} height={40} round />
          <div className="iv-listitem__text">
            <span
              className="iv-skeleton"
              style={{ width: '70%', height: 14, marginBottom: 8 }}
              aria-hidden="true"
            />
            <Skeleton width="40%" height={12} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** A loading card: a title line, a figure and two lines (the « carte » variant of Skeleton). */
export function SkeletonCard({ label }: { label: string }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a placeholder, not a group of controls
    <div
      className="iv-box iv-vstack iv-skeletoncard"
      role="group"
      aria-busy="true"
      aria-label={label}
    >
      <Skeleton width="45%" height={12} />
      <Skeleton width="60%" height={28} />
      <Skeleton width="90%" />
      <Skeleton width="75%" />
    </div>
  )
}

/** A loading table: a header row and its rows (the « tableau » variant of Skeleton). */
export function SkeletonTable({
  label,
  rows = 4,
  columns = 4,
}: {
  label: string
  rows?: number
  columns?: number
}) {
  // The sheet draws four columns (2fr 1fr 1fr 1fr); another count keeps the first one wider.
  const template =
    columns === 4 ? undefined : { gridTemplateColumns: `2fr repeat(${columns - 1}, 1fr)` }
  const line = (cells: number, height: number, key: string) => (
    <div
      className={cx('iv-skeletontable__row', key === 'head' && 'iv-skeletontable__row--head')}
      style={template}
      key={key}
    >
      {Array.from({ length: cells }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholder cells have no identity
        <Skeleton key={i} width={i === 0 ? '80%' : '55%'} height={height} />
      ))}
    </div>
  )
  return (
    <div className="iv-skeletontable" role="status" aria-busy="true">
      <span className="iv-sr">{label}</span>
      {line(columns, 14, 'head')}
      {Array.from({ length: rows }, (_, i) => line(columns, 14, `row-${i}`))}
    </div>
  )
}

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'error' | 'plain'

/** Badge: a short state or category. The text says it; the colour only repeats it. */
export function Badge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: BadgeTone
  children: ReactNode
  className?: string
}) {
  return (
    <span className={cx('iv-badge', tone !== 'neutral' && `iv-badge--${tone}`, className)}>
      {children}
    </span>
  )
}

/**
 * Avatar: initials on the brand surface, or a photo that fills its disc (D0 v35 `.iv-avatar--photo`:
 * an image in the disc, on its own plain background, never cut out). Decorative when a name is
 * beside it.
 */
export function Avatar({
  name,
  initials: letters,
  src,
  size = 'md',
  decorative,
}: {
  name: string
  /** The letters to show, over those of the name. */
  initials?: string
  src?: string
  size?: 'sm' | 'md' | 'lg'
  decorative?: boolean
}) {
  const className = cx('iv-avatar', size !== 'md' && `iv-avatar--${size}`)
  if (src) {
    return (
      <span className={cx(className, 'iv-avatar--photo')}>
        <img src={src} alt={decorative ? '' : name} />
      </span>
    )
  }
  return decorative ? (
    <span className={className} aria-hidden="true">
      {letters ?? initials(name)}
    </span>
  ) : (
    <span className={className} role="img" aria-label={name}>
      {letters ?? initials(name)}
    </span>
  )
}

// ---------- SidePanel, Prose, Glossary ----------

const waitLines = [32, 100, 100, 86, 48]

/** The head, the search, the body and the foot of a SidePanel, modal or clear. */
function PanelParts({
  id,
  title,
  sub,
  heading,
  body,
  close,
  search,
  state,
  failed,
  onRetry,
  back,
  actions,
  tools,
  submit,
  foot,
  buttons,
  onCancel,
  children,
  locale,
}: Pick<
  SidePanelProps,
  | 'tools'
  | 'buttons'
  | 'title'
  | 'sub'
  | 'search'
  | 'failed'
  | 'onRetry'
  | 'back'
  | 'actions'
  | 'submit'
  | 'foot'
  | 'children'
> & {
  id: string
  heading: RefObject<HTMLHeadingElement | null>
  body: RefObject<HTMLDivElement | null>
  close: () => void
  state: NonNullable<SidePanelProps['state']>
  /** « Annuler », the drop asked for: closes without the question. */
  onCancel: () => void
} & WithLocale) {
  return (
    <>
      <div className="iv-sidepanel__head">
        {sub ? (
          <div className="iv-sidepanel__titles">
            <h2 className="iv-sidepanel__title" id={id} tabIndex={-1} ref={heading}>
              {title}
            </h2>
            <span className="iv-sidepanel__sub">{sub}</span>
          </div>
        ) : (
          <h2 className="iv-sidepanel__title" id={id} tabIndex={-1} ref={heading}>
            {title}
          </h2>
        )}
        {tools}
        <IconButton icon="close" label={tx('ui.close', locale)} onClick={close} />
      </div>
      {search && <search className="iv-sidepanel__search">{search}</search>}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: D0 makes the text a focusable region, scrolled by the keyboard */}
      <div className="iv-sidepanel__body" tabIndex={0} ref={body}>
        {state === 'loading' && (
          <div className="iv-sidepanel__wait" role="status">
            <span className="iv-sr">{tx('ui.panel.loading', locale)}</span>
            {waitLines.map((width, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
              <span key={i} className="iv-skeleton" style={{ width: `${width}%` }} />
            ))}
          </div>
        )}
        {state === 'failed' && (
          <div className="iv-sidepanel__error" role="alert">
            <p>
              {tx('ui.panel.failed', locale)}
              {failed && <> {failed}</>}
            </p>
            {onRetry && (
              <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
                {tx('ui.retry', locale)}
              </Button>
            )}
          </div>
        )}
        {state === 'ready' && children}
      </div>
      <div className={cx('iv-sidepanel__foot', submit?.cancel && 'iv-sidepanel__foot--end')}>
        {foot && <p className="iv-sidepanel__note">{foot}</p>}
        {buttons ? (
          buttons
        ) : submit ? (
          <FormActions onCancel={onCancel} submit={submit} locale={locale} />
        ) : (
          <>
            {actions}
            <Button variant="secondary" onClick={close}>
              {back ?? tx('ui.close', locale)}
            </Button>
          </>
        )}
      </div>
    </>
  )
}

type SidePanelProps = {
  open: boolean
  onClose: () => void
  title: ReactNode
  /** Under the title: what a form is about (« Carte d'identité, recto »). */
  sub?: ReactNode
  /** A Prose (a legal page) or a Glossary; a CMS content, in French and English; a form's fields. */
  children?: ReactNode
  state?: 'loading' | 'ready' | 'failed'
  onRetry?: () => void
  /** After « Ce texte n'a pas pu être affiché. »: « Votre dossier n'est pas touché… ». */
  failed?: ReactNode
  /** The foot's button in a journey: « Revenir à ma souscription », « Revenir à mon dossier ». */
  back?: string
  /** Before the return, in the foot: « Demander à l'assistante » in the glossary. */
  actions?: ReactNode
  /**
   * The head's own controls, before the close button (D2 v211 PAR-volets: « Ouvrir la fiche dans
   * un nouvel onglet »): icon buttons or icon links.
   */
  tools?: ReactNode
  /**
   * A form's main action (« Enregistrer »): the foot is then « Annuler », which closes, and this
   * button, in D0 v71's order; `back` and `actions` are a text's foot and do not apply.
   */
  submit?: FormSubmit
  /**
   * A sentence in the foot, before its buttons (D3 v203 `BO-70-depot-etats` 12, #876): on the
   * left of the buttons on one line, above them when the room lacks and under 600 px. It stays in
   * view while the body scrolls (« Rien n'est visible avant « Publier ». »).
   */
  foot?: ReactNode
  /**
   * A form's entry not saved (D0 v74): every closing (Escape, « Fermer », the scrim, the drag of
   * the sheet, the browser's « Retour », D0 v75) asks « Enregistrer vos modifications ? » first;
   * `submit`'s « Annuler », the drop asked for, closes at once after `onDiscard`.
   */
  unsaved?: Unsaved
  /** The glossary's search field and its count (D0 v53), over the text. */
  search?: ReactNode
  /**
   * What takes the focus as it opens, inside the panel: a selector, or a function of the panel
   * (`firstField` for a form); the title by default.
   */
  start?: string | ((panel: HTMLElement) => HTMLElement | null)
  /**
   * 560 px at most by default, `wide` (720 px, D0 v58) for several blocks. Under 600 px both are
   * the same rising sheet. The narrow panel (372 px) has no scrim and is not modal (D0 v72): it is
   * FormPanel's, never this modal's.
   */
  size?: 'wide'
  /**
   * Not modal, on a clear backdrop (D0 v117): the panel starts an action from what the person
   * is looking at, and the page stays readable and usable beside it. See `ClearSidePanel`.
   */
  clear?: boolean
  /**
   * The foot's own buttons, in their order, in place of « Fermer » (D0 v138, JourneyDetail:
   * « Recommencer depuis le début » and « Reprendre à l'étape N »).
   */
  buttons?: ReactNode
  /** A variant of the panel (`iv-entry-panel`, D0 v138). */
  className?: string
  /** A variant of its scrim (`iv-entry-scrim-full`: full screen under 600 px, D0 v138). */
  scrimClassName?: string
} & WithLocale

/**
 * SidePanel (D0 v33): a text to read over the page, without leaving it: the legal pages of the
 * footer, the glossary. A modal on the page's inline end (560 px; under 600 px the whole screen,
 * from the bottom), over the demonstration banner like every modal. As it opens the focus goes
 * to the title, which the screen reader announces before the text; the body scrolls on its own
 * and by the keyboard. Escape, « Fermer », the scrim, the foot's button and the browser's
 * « Retour » close it (opening adds an entry to the history), and the focus goes back to the link
 * that opened it; the page stays mounted behind, with what was typed. `back` names the return in
 * a journey (« Revenir à ma souscription »); out of one the foot's button is « Fermer ». A new
 * `title` (a link to another legal page, which replaces the content) takes the focus again.
 * `loading` shows Skeleton lines, `failed` a sentence and « Réessayer »: the return stays.
 * Closing (D0 v35), the panel leaves the way it came in (`.is-leaving`, downwards under 600 px)
 * and the scrim fades; both go at the end of the animation, and a click meanwhile reaches the page.
 * `search` (D0 v53, the glossary's search) sits between the head and the text, in a `search`
 * element `.iv-sidepanel__search` (D0 draws `div role="search"`, the same role), and does not
 * scroll with the text; `start` names
 * what takes the focus as the panel opens, the title by default (LexiconPanel).
 *
 * A form opened from another (D0 v70, BO-41) opens here too, at 560 or 720 px, one form in view
 * at a time: `submit` makes the foot a form's (D0 v71), « Annuler » then the main action on the
 * right, stacked the whole width when they do not fit on one line. A short form that leaves what
 * it comments in view (refusing a piece beside its document) is not modal: FormPanel (D0 v72).
 *
 * `clear` (D0 v117): a panel that starts an action from what the person is looking at, the page
 * readable and usable beside it, with no scrim (`ClearSidePanel`); under 600 px, this modal sheet.
 * A form whose « Annuler » only closes, restoring nothing, says `submit.cancel: 'tertiary'`.
 */
export function SidePanel(props: SidePanelProps) {
  // Under 600 px there is no room for the page beside it: the clear panel is the modal sheet.
  const phone = useMedia(dialogSheetMedia)
  return props.clear && !phone ? <ClearSidePanel {...props} /> : <ModalSidePanel {...props} />
}

function ModalSidePanel({
  open,
  onClose,
  title,
  children,
  state = 'ready',
  onRetry,
  failed,
  back,
  actions,
  tools,
  submit,
  foot,
  unsaved,
  sub,
  search,
  start,
  size,
  buttons,
  className,
  scrimClassName,
  locale,
}: SidePanelProps) {
  const id = useId()
  const layer = useModalLayer(open)
  const { ask, question } = useUnsavedQuestion(unsaved, open, locale)
  const now = useRef(onClose)
  now.current = onClose
  // Every closing goes through the question (D0 v74); with no entry, at once.
  const close = useCallback(() => ask(() => now.current()), [ask])
  const ref = useModal(layer.ready, close, layer.scrim, start ?? '.iv-sidepanel__title')
  // « Retour » has taken the panel's entry off already: with an entry not saved, the entry comes
  // back before the question, so that a panel kept open is closed by the next « Retour » again.
  const [again, setAgain] = useState(0)
  const pending = useRef(unsaved)
  pending.current = unsaved
  useBackCloses(
    layer.ready,
    () => {
      if (pending.current) setAgain((n) => n + 1)
      close()
    },
    again,
  )
  const heading = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  // A new title (a link of the text to another page) takes the focus and the text goes back to
  // its top: compared by what it reads, so a title given as an element counts too.
  const shown = useRef<string | null>(null)
  useEffect(() => {
    const now = heading.current?.textContent ?? null
    if (!layer.ready) {
      shown.current = null
      return
    }
    if (shown.current === null) shown.current = now
    if (now === shown.current) return
    shown.current = now
    if (body.current) body.current.scrollTop = 0
    heading.current?.focus()
  })
  // Under 600 px (D0 v50) the panel is a sheet: dragging its head (or its handle) down closes it,
  // past a quarter of its height or 96 px; a shorter drag brings it back. Dragging the text only
  // scrolls it. « Fermer » stays the way that needs no gesture.
  // One pointer drives the drag: the first finger, or the main button of a mouse or a pen.
  const drag = useRef<{ id: number; y: number; dy: number } | null>(null)
  const panel = ref as { current: HTMLElement | null }
  const dragStart = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement
    const onHead = target === event.currentTarget || target.closest('.iv-sidepanel__head')
    if (drag.current || !event.isPrimary || event.button !== 0) return
    if (!onHead || target.closest('button, a') || !window.matchMedia?.(dialogSheetMedia)?.matches)
      return
    drag.current = { id: event.pointerId, y: event.clientY, dy: 0 }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const dragMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.id !== event.pointerId || !panel.current) return
    drag.current.dy = Math.max(0, event.clientY - drag.current.y)
    panel.current.style.transform = `translateY(${drag.current.dy}px)`
  }
  // A drag the browser cancels (a call, a gesture of the system) brings the sheet back, however far.
  const dragEnd = (event: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const done = drag.current
    if (!done || done.id !== event.pointerId) return
    drag.current = null
    if (!panel.current) return
    panel.current.style.transform = ''
    if (!cancelled && done.dy > Math.min(96, panel.current.offsetHeight / 4 || 96)) close()
  }
  // Closing (D0 v35), the panel goes back the way it came and the scrim fades, then both go.
  const leave = useLeaving(open, ref)
  if (!leave.shown) return question || null
  const motion = leave.leaving ? 'is-leaving' : 'is-entering'
  return (
    <>
      {layer.place(
        // biome-ignore lint/a11y/noStaticElementInteractions: a click on the scrim closes, beside Escape and the close button
        <div
          ref={layer.scrim}
          className={cx('iv-scrim iv-scrim--modal iv-scrim--side', scrimClassName, motion)}
          inert={leave.leaving || undefined}
          onMouseDown={(event) => event.target === event.currentTarget && close()}
        >
          <div
            ref={ref}
            className={cx('iv-sidepanel', size && `iv-sidepanel--${size}`, className, motion)}
            role="dialog"
            aria-modal="true"
            aria-labelledby={id}
            onPointerDown={dragStart}
            onPointerMove={dragMove}
            onPointerUp={(event) => dragEnd(event)}
            onPointerCancel={(event) => dragEnd(event, true)}
          >
            <PanelParts
              id={id}
              title={title}
              sub={sub}
              heading={heading}
              body={body}
              close={close}
              search={search}
              state={state}
              failed={failed}
              onRetry={onRetry}
              back={back}
              actions={actions}
              tools={tools}
              submit={submit}
              foot={foot}
              buttons={buttons}
              onCancel={() => {
                unsaved?.onDiscard()
                onClose()
              }}
              locale={locale}
            >
              {children}
            </PanelParts>
          </div>
        </div>,
      )}
      {question}
    </>
  )
}

/**
 * The clear SidePanel (D0 v117, BO-44 « Relancer un criblage »): it starts an action from what
 * the person is looking at, and the page stays readable and usable. No scrim: the backdrop is
 * clear and lets clicks through to the page (`.iv-scrim--clear`), from under the demo banner,
 * which stays in view; a click on the page does not close it, so a search in progress is not
 * lost. `aria-modal="false"`, any width. The focus goes to `start` (the title by default) as it
 * opens, and is not held: Tab can go back to the page. Escape (from the panel or the page beside
 * it), « Fermer » and « Annuler » close it, after the question when an entry is not saved, and
 * give the focus back to the button that opened it. Under 600 px SidePanel draws the modal sheet
 * instead.
 */
function ClearSidePanel({
  open,
  onClose,
  title,
  children,
  state = 'ready',
  onRetry,
  failed,
  back,
  actions,
  tools,
  submit,
  foot,
  unsaved,
  sub,
  search,
  start,
  size,
  buttons,
  locale,
}: SidePanelProps) {
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  const scrim = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const leave = useLeaving(open, panel)
  const { ask, question } = useUnsavedQuestion(unsaved, open, locale)
  const now = useRef(onClose)
  now.current = onClose
  const close = useCallback(() => ask(() => now.current()), [ask])
  // The button that opened it, kept as it opens: the focus goes back there once it is closed,
  // when the focus was in the panel (or lost with it); one moved to the page stays there.
  const opener = useRef<HTMLElement | null>(null)
  const wasOpen = useRef(false)
  const begin = useRef(start)
  begin.current = start
  const giveBack = useCallback(() => {
    const active = document.activeElement
    const lost = !active || active === document.body || Boolean(panel.current?.contains(active))
    if (lost && opener.current?.isConnected) opener.current.focus()
  }, [])
  const toStart = useCallback(() => {
    const node = panel.current
    if (!node) return
    const first = begin.current ?? '.iv-sidepanel__title'
    const target =
      typeof first === 'function' ? first(node) : node.querySelector<HTMLElement>(first)
    ;(target ?? heading.current)?.focus({ preventScroll: true })
  }, [])
  useLayoutEffect(() => {
    const was = wasOpen.current
    wasOpen.current = open
    if (open && !was) {
      const active = document.activeElement
      opener.current =
        active instanceof HTMLElement && !panel.current?.contains(active) ? active : null
      toStart()
      return
    }
    if (open || !was) return
    giveBack()
  }, [open, giveBack, toStart])
  // Nothing holds the focus in a clear panel: the element that had it taken away with its part
  // (a choice that opens the next state, as BO-44's « Titulaire ») would drop it to the top of
  // the page. It goes to the panel's start again, as it opened; one moved to the page stays there.
  useEffect(() => {
    const node = panel.current
    if (!open || !node) return
    let last: Element | null = null
    const onFocus = (event: FocusEvent) => {
      last = event.target instanceof Element ? event.target : null
    }
    const watch = new MutationObserver(() => {
      if (!last || last.isConnected) return
      last = null
      const active = document.activeElement
      if (!active || active === document.body) toStart()
    })
    node.addEventListener('focusin', onFocus)
    watch.observe(node, { childList: true, subtree: true })
    return () => {
      node.removeEventListener('focusin', onFocus)
      watch.disconnect()
    }
  }, [open, toStart])
  // A panel closed by taking it away (the back office's, opened by its address) is unmounted
  // still open: the focus goes back as it goes, as the modal layer's does.
  useLayoutEffect(() => () => giveBack(), [giveBack])
  // Under the demo banner (D0 v117), which stays in view: the backdrop starts at its bottom, as
  // the page scrolls and as the window changes size.
  useLayoutEffect(() => {
    if (!leave.shown) return
    const place = () => {
      const banner = document.querySelector('.iv-demobanner')
      const top = Math.max(0, banner?.getBoundingClientRect().bottom ?? 0)
      scrim.current?.style.setProperty('--iv-clear-top', `${top}px`)
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, { passive: true })
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place)
    }
  }, [leave.shown])
  useEffect(() => {
    if (!open) return
    // Heard on the window, after the page's own listeners: a menu or a popup that closes on
    // Escape calls `preventDefault`, and `freeKey` leaves the key to it; a modal answers its own.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !freeKey(event)) return
      const target = event.target instanceof Element ? event.target : null
      const inPanel = Boolean(target && panel.current?.contains(target))
      if (!inPanel && target?.closest('[data-iv-modals], [aria-modal="true"]')) return
      event.preventDefault()
      close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])
  if (!leave.shown) return question || null
  const motion = leave.leaving ? 'is-leaving' : 'is-entering'
  return (
    <>
      <div
        ref={scrim}
        className={cx('iv-scrim iv-scrim--side iv-scrim--clear', motion)}
        inert={leave.leaving || undefined}
      >
        <div
          ref={panel}
          className={cx('iv-sidepanel', size && `iv-sidepanel--${size}`, motion)}
          role="dialog"
          aria-modal="false"
          aria-labelledby={id}
        >
          <PanelParts
            id={id}
            title={title}
            sub={sub}
            heading={heading}
            body={body}
            close={close}
            search={search}
            state={state}
            failed={failed}
            onRetry={onRetry}
            back={back}
            actions={actions}
            tools={tools}
            submit={submit}
            foot={foot}
            buttons={buttons}
            onCancel={() => {
              unsaved?.onDiscard()
              onClose()
            }}
            locale={locale}
          >
            {children}
          </PanelParts>
        </div>
      </div>
      {question}
    </>
  )
}

/**
 * Prose (D0 v33): the long text of a legal page in a SidePanel or a page: `<h3>` titles,
 * paragraphs, lists, links (one to another site says it opens a new tab: `Link external`).
 * `updatedOn` writes « Mise à jour le 12/11/2026 » above it.
 */
export function Prose({
  updatedOn,
  children,
  locale,
}: { updatedOn?: string; children: ReactNode } & WithLocale) {
  return (
    <div className="iv-prose">
      {updatedOn && (
        <p className="iv-prose__meta">
          {fill(tx('ui.panel.updated', locale), { date: updatedOn })}
        </p>
      )}
      {children}
    </div>
  )
}

/** A text with its first match of the search marked (`mark`), accents and capitals ignored. */
function Marked({ text, query }: { text: string; query?: string }) {
  const found = query ? firstMatch(text, query) : undefined
  if (!found) return <>{text}</>
  return (
    <>
      {found.before}
      <mark>{found.match}</mark>
      {found.after}
    </>
  )
}

/**
 * Glossary (D0 v33): the terms in alphabetical order, the one asked for (`target`, from a
 * TermHelp's « Voir le lexique ») marked and brought into view. One source with TermHelp and the
 * assistant's `explain_term`: CMS contents, in French and English.
 *
 * `query` (D0 v53): only the terms that hold the letters typed, those whose name does first, then
 * those whose definition does, accents and capitals ignored; the first match of each name and of
 * each definition is marked (`mark`). None: « Aucun terme ne correspond à « … ». », a line, and
 * « Demander à l'assistante », which hands `onAsk` the question « Que veut dire « … » ? ».
 */
export function Glossary({
  intro,
  terms,
  target,
  query,
  onAsk,
  before,
  locale,
}: {
  /** « Les mots des documents du fonds, expliqués simplement. » */
  intro?: ReactNode
  terms: { key: string; term: string; definition: string }[]
  target?: string
  /** The search, once it has settled (LexiconPanel waits 300 ms after the last key). */
  query?: string
  /** Opens the assistant with the question asked, from the state with no term found. */
  onAsk?: (question?: string) => void
  /** Shift+Tab from the term asked for goes there (LexiconPanel's field), not to the text. */
  before?: () => void
} & WithLocale) {
  const id = useId()
  const marked = useRef<HTMLElement>(null)
  const searching = Boolean(query?.trim())
  const shown = searching ? searchGlossary(terms, query ?? '') : terms
  const aim = searching ? undefined : target
  useEffect(() => {
    if (aim) marked.current?.scrollIntoView?.({ block: 'nearest' })
  }, [aim])
  if (searching && shown.length === 0) {
    const typed = query?.trim() ?? ''
    return (
      <div className="iv-glossary__none">
        <p>
          <b>{fill(tx('ui.glossary.nomatch', locale), { query: typed })}</b>
        </p>
        <p>{tx('ui.glossary.nomatch.text', locale)}</p>
        {onAsk && (
          <Button
            variant="secondary"
            size="sm"
            icon="assistant"
            onClick={() => onAsk(fill(tx('ui.glossary.question', locale), { term: typed }))}
          >
            {tx('ui.term.ask', locale)}
          </Button>
        )}
      </div>
    )
  }
  return (
    <>
      {intro && !searching && <p className="iv-glossary__intro">{intro}</p>}
      <dl className="iv-glossary">
        {shown.map((entry) => {
          const is = entry.key === aim
          return (
            <div key={entry.key} className={is ? 'is-target' : undefined}>
              <dt
                id={is ? id : undefined}
                tabIndex={is ? -1 : undefined}
                ref={is ? marked : null}
                onKeyDown={
                  is && before
                    ? (event) => {
                        if (event.key !== 'Tab' || !event.shiftKey) return
                        event.preventDefault()
                        before()
                      }
                    : undefined
                }
              >
                <Marked text={entry.term} query={query} />
              </dt>
              <dd>
                <Marked text={entry.definition} query={query} />
              </dd>
            </div>
          )
        })}
      </dl>
    </>
  )
}

/**
 * LexiconPanel (D0 v53, the glossary with its search, INV-20): a SidePanel « Lexique » whose
 * search field stays over the list. The list follows the letters typed 300 ms after the last
 * key, the count is said (« 2 termes trouvés »), and with no term found the assistant is offered
 * with the question. Opened from a term (`target`, a TermHelp's « Voir le lexique »), the panel
 * comes to that term with the field empty, and the focus goes to the term: the search is one
 * Shift+Tab away; without one the focus goes to the title. Escape in the field empties it (and
 * gives the whole list back), a second Escape closes; the field is emptied at each opening.
 * `state`, `onRetry` and `failed` are the SidePanel's: the glossary is a CMS content, loaded or
 * not; while it is not there, the field is left out, having nothing to search.
 */
export function LexiconPanel({
  open,
  onClose,
  title,
  intro,
  terms,
  target,
  back,
  onAsk,
  state = 'ready',
  onRetry,
  failed,
  query: asked,
  locale,
}: {
  open: boolean
  onClose: () => void
  /**
   * A search typed outside the panel (D2 PAR-80-aide, state 6: « depuis la page »): the panel
   * opens with it in its field, already applied.
   */
  query?: string
  /** « Lexique » by default. */
  title?: ReactNode
  intro?: ReactNode
  terms: { key: string; term: string; definition: string }[]
  target?: string
  /** The foot's return in a journey: « Revenir à mon dossier ». */
  back?: string
  /** Opens the assistant: from the foot without a question, from no term found with it. */
  onAsk?: (question?: string) => void
  state?: 'loading' | 'ready' | 'failed'
  onRetry?: () => void
  /** After « Ce texte n'a pas pu être affiché. »: « Votre dossier n'est pas touché… ». */
  failed?: ReactNode
} & WithLocale) {
  const id = useId()
  const ready = state === 'ready'
  const field = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    if (open) {
      if (asked) {
        setTyped(asked)
        setQuery(asked)
      }
      return
    }
    setTyped('')
    setQuery('')
  }, [open, asked])
  useEffect(() => {
    const wait = setTimeout(() => setQuery(typed), 300)
    return () => clearTimeout(wait)
  }, [typed])
  const clear = () => {
    setTyped('')
    setQuery('')
    field.current?.focus()
  }
  const searching = Boolean(query.trim())
  const found = searching ? searchGlossary(terms, query).length : terms.length
  const none = searching && found === 0
  const label = tx('ui.glossary.search', locale)
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={title ?? tx('ui.glossary.title', locale)}
      back={back}
      state={state}
      onRetry={onRetry}
      failed={failed}
      start={
        ready && target && terms.some((entry) => entry.key === target)
          ? '.iv-glossary > .is-target > dt'
          : undefined
      }
      actions={
        onAsk && ready && !none ? (
          <Button variant="tertiary" icon="assistant" onClick={() => onAsk()}>
            {tx('ui.term.ask', locale)}
          </Button>
        ) : undefined
      }
      search={
        ready && (
          <>
            <label className="iv-sr" htmlFor={id}>
              {label}
            </label>
            <div className="iv-input iv-input--search">
              <Icon name="search" size="sm" />
              <input
                ref={field}
                id={id}
                type="search"
                placeholder={label}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape' || !typed) return
                  // The first Escape empties the field; the panel answers the next one.
                  event.preventDefault()
                  clear()
                }}
              />
              {typed && (
                <IconButton
                  icon="close"
                  size="sm"
                  label={tx('ui.search.clear', locale)}
                  onClick={clear}
                />
              )}
            </div>
            <p className={cx('iv-sidepanel__count', (!searching || none) && 'iv-sr')} role="status">
              {!searching
                ? ''
                : none
                  ? tx('ui.glossary.none', locale)
                  : fill(tx(`ui.glossary.found.${pluralForm(found, locale)}`, locale), {
                      count: String(found),
                    })}
            </p>
          </>
        )
      }
      locale={locale}
    >
      <Glossary
        intro={intro}
        terms={terms}
        target={target}
        query={query}
        onAsk={onAsk}
        before={() => field.current?.focus()}
        locale={locale}
      />
    </SidePanel>
  )
}

// ---------- TermHelp ----------

/**
 * TermHelp (D0 v33): a technical word explained where it is written, in two sentences. The word
 * is a button in the run of the text, under a dotted line (no icon, no link colour), named by
 * the word and « , définition »; a click, a touch, Enter or Space opens the definition (never a
 * hover), under the word, aligned on its start, or above it or on its end when room lacks. The
 * definition is a group named by the term, after the word in the reading order; the focus stays
 * on the word; Escape closes and keeps it there; a click elsewhere or the focus leaving closes.
 * Closing, it fades where it was (D0 v35, `.is-leaving`), and a click meanwhile goes through it.
 * Closed, the definition stays in the page, `hidden`, so that `aria-controls` names it, as D0's
 * preview writes it. Under 600 px it opens in a BottomSheet, which exists only while open: the
 * word then carries no `aria-controls`. `here` is the line « Pour ce fonds : … », left out when
 * the value is beside the word. « Voir le lexique » and « Demander à l'assistante » appear with
 * their handlers (none without an assistant). One mark per screen and per term, at its first
 * appearance, never in a title, a button, a link, a tab or a badge; not in the partners' space or
 * the back office.
 */
export function TermHelp({
  term,
  definition,
  here,
  children,
  onLexicon,
  onAsk,
  up,
  locale,
}: {
  /** The term as the glossary names it: « Centralisation ». */
  term: string
  /** Two sentences at most (240 characters): the rest goes to the glossary. */
  definition: ReactNode
  /** « chaque jeudi à 12 h, heure de Paris. », after « Pour ce fonds : ». */
  here?: ReactNode
  /** The word as written on the screen. */
  children: ReactNode
  onLexicon?: () => void
  onAsk?: () => void
  /**
   * Opens above the word when there is room there (D0 v46, `.iv-term__pop--up`): over a figure,
   * so that the definition never covers the number it explains (PerformanceFigure).
   */
  up?: boolean
} & WithLocale) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState<{ up: boolean; end: boolean }>({ up: false, end: false })
  const phone = useMedia(dialogSheetMedia)
  const wrap = useRef<HTMLSpanElement>(null)
  const word = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLSpanElement>(null)
  const desk = open && !phone
  // Closed on a desk (D0 v35), the definition fades (`.is-leaving`) where it was, then is hidden.
  const leave = useLeaving(open, pop, !phone)
  const fading = leave.leaving
  useLayoutEffect(() => {
    if (!desk) return fading ? undefined : setPlace({ up: false, end: false })
    const box = pop.current?.getBoundingClientRect()
    const at = word.current?.getBoundingClientRect()
    if (!box || !at) return
    const rtl = getComputedStyle(pop.current as HTMLElement).direction === 'rtl'
    const margin = 8
    setPlace({
      end: rtl ? box.left < margin : box.right > window.innerWidth - margin,
      up: (up || box.bottom > window.innerHeight - margin) && at.top > box.height + 2 * margin,
    })
  }, [desk, fading, up])
  useEffect(() => {
    if (!desk) return
    const outside = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  }, [desk])
  // The focus goes back to the word before the action, so that a SidePanel it opens gives the
  // focus back to the word, not to a button about to be hidden.
  const act = (handler: () => void) => () => {
    word.current?.focus()
    setOpen(false)
    handler()
  }
  const actions = (onLexicon || onAsk) && (
    <>
      {onLexicon && (
        <Button variant="tertiary" size="sm" onClick={act(onLexicon)}>
          {tx('ui.term.lexicon', locale)}
        </Button>
      )}
      {onAsk && (
        <Button variant="tertiary" size="sm" icon="assistant" onClick={act(onAsk)}>
          {tx('ui.term.ask', locale)}
        </Button>
      )}
    </>
  )
  const herePart = here && (
    <>
      <b>{tx('ui.term.here', locale)}</b> {here}
    </>
  )
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape and the focus leaving close the definition the word opened
    <span
      className="iv-term"
      ref={wrap}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !desk) return
        event.stopPropagation()
        setOpen(false)
        word.current?.focus()
      }}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null
        if (desk && next && !event.currentTarget.contains(next)) setOpen(false)
      }}
    >
      <button
        type="button"
        className="iv-term__word"
        ref={word}
        aria-expanded={open}
        aria-controls={phone ? undefined : `${id}-p`}
        onClick={() => setOpen((was) => !was)}
      >
        {children}
        <span className="iv-sr">{tx('ui.term.suffix', locale)}</span>
      </button>
      {!phone && (
        // biome-ignore lint/a11y/useSemanticElements: D0 draws the definition as a span in the run of the text, a group named by the term (a fieldset cannot sit in a sentence)
        <span
          className={cx(
            'iv-term__pop',
            open && 'is-entering',
            leave.leaving && 'is-leaving',
            place.up && 'iv-term__pop--up',
            place.end && 'iv-term__pop--end',
          )}
          id={`${id}-p`}
          role="group"
          aria-labelledby={`${id}-n`}
          hidden={!leave.shown}
          inert={leave.leaving || undefined}
          ref={pop}
        >
          <span className="iv-term__name" id={`${id}-n`}>
            {term}
          </span>
          <span className="iv-term__def">{definition}</span>
          {herePart && <span className="iv-term__here">{herePart}</span>}
          {actions && <span className="iv-term__actions">{actions}</span>}
        </span>
      )}
      {phone && (
        <BottomSheet open={open} onClose={() => setOpen(false)} title={term} locale={locale}>
          <p className="iv-term__def">{definition}</p>
          {herePart && <p className="iv-term__here">{herePart}</p>}
          {actions && <div className="iv-term__actions">{actions}</div>}
        </BottomSheet>
      )}
    </span>
  )
}
