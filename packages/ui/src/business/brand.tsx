'use client'

import { t } from '@1vest/i18n'
import { type DragEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { Button, ButtonLink, IconButton, TextButton } from '../app/actions'
import { Avatar, Badge } from '../app/feedback'
import { Check } from '../app/inputs'
import { cx, FirmLogo, fill, Icon, Logo, tx, type WithLocale } from '../core'
import { adjustFirmColor, firmAccent, isHexColor } from '../firmcolor'
import { ColorPicker } from './colorpick'
import { GuideMenu, GuideTag, type JourneyKind, JourneyKindTag } from './guide'
import { DemoQr } from './journey'

// ---------- Co-branding ----------

/**
 * CoBrandHeader: 1vest's logo, a rule, the firm's logo, then the space's name; the end holds
 * the notifications and the account.
 */
export function CoBrandHeader({
  app,
  firm,
  inverse,
  end,
  locale,
}: {
  /** « Espace partenaires ». */
  app: string
  firm?: { name: string; logo?: string }
  inverse?: boolean
  end?: ReactNode
} & WithLocale) {
  return (
    <header className={cx('iv-cobrand', inverse && 'iv-cobrand--inverse')}>
      <div className="iv-cobrand__logos">
        <Logo onDark={inverse} className="iv-cobrand__ez" locale={locale} />
        {firm && (
          <>
            <span className="iv-cobrand__sep" aria-hidden="true" />
            <FirmLogo name={firm.name} src={firm.logo} plate={inverse} />
          </>
        )}
      </div>
      <span className="iv-cobrand__app">{app}</span>
      {end && <div className="iv-cobrand__end">{end}</div>}
    </header>
  )
}

/**
 * AdviserCard: the client's adviser, the firm's colour on the band only when white text reaches
 * 4.5:1 on it (otherwise ink), and the ways to reach them. `inline` for a side column.
 */
export function AdviserCard({
  label: band,
  initials,
  name,
  title,
  firm,
  color,
  photo,
  actions,
  inline,
  onMail,
  onCall,
  locale,
}: {
  name: string
  /** « Conseiller en gestion de patrimoine, Lyon ». */
  title: string
  firm: string
  /** The firm's colour, `#rrggbb`, as the rule kept or adjusted it (ColorField, D0 v30); the band
   * takes white or ink text, whichever reads. Without it, 1vest's ink. */
  color?: string
  photo?: string
  /** The card's actions (Écrire, Appeler, Prendre rendez-vous). */
  actions?: ReactNode
  inline?: boolean
  onMail?: () => void
  onCall?: () => void
  /** The band's word, « Votre conseiller » by default; « Votre contact » for our own team (D1 v178). */
  label?: string
  /** The avatar's letters when the name does not give them (« 1V » for 1vest, D1 v178). */
  initials?: string
} & WithLocale) {
  if (inline) {
    return (
      <div className="iv-adviser iv-adviser--inline">
        <Avatar name={name} src={photo} decorative />
        <span className="iv-adviser__text">
          <span className="iv-adviser__name">{name}</span>
          <span className="iv-adviser__meta">
            {fill(tx('ui.adviser.inline', locale), { firm })}
          </span>
        </span>
        {onMail && (
          <IconButton
            icon="mail"
            label={fill(tx('ui.adviser.mail', locale), { name })}
            onClick={onMail}
          />
        )}
        {onCall && (
          <IconButton
            icon="call"
            label={fill(tx('ui.adviser.call', locale), { name })}
            onClick={onCall}
          />
        )}
      </div>
    )
  }
  const label = band ?? tx('ui.adviser.yours', locale)
  return (
    <section className="iv-adviser" aria-label={label}>
      <div className="iv-adviser__band" style={firmAccent(color)}>
        <span>{label}</span>
        <span>{firm}</span>
      </div>
      <div className="iv-adviser__body">
        <Avatar name={name} initials={initials} src={photo} size="lg" decorative />
        <span>
          <span className="iv-adviser__name">{name}</span>
          <span className="iv-adviser__meta">{title}</span>
        </span>
      </div>
      {actions && <div className="iv-adviser__actions">{actions}</div>}
    </section>
  )
}

/**
 * ColorField (D0 v30, PAR-61): where a firm's head sets the firm's accent, `#RRGGBB`. A colour
 * that does not let the band's text read is never dropped: the field proposes the nearest shade
 * that does (the rule of `adjustFirmColor`), with « Utiliser la couleur proposée » and « Revenir à
 * la couleur par défaut »; saved without a choice, the proposed one is kept (the server applies
 * the rule again). `fromSite` says the value is the one read from the firm's site, kept or
 * adjusted by the server: then only a line of help says so, no alert, no step. No contrast ratio
 * is shown. `preview` is the AdviserCard that the colour tints, placed under the field.
 * The swatch opens ColorPicker (D0 v162-v163, #1242), never the browser's picker; the code stays
 * typable beside it. « Valider la couleur » writes the code into the field and the focus comes
 * back to the swatch, as it does on « Annuler », Escape or a click outside.
 */
export function ColorField({
  id: givenId,
  value,
  onChange,
  fromSite,
  onUseProposed,
  onReset,
  preview,
  siteColors,
  firmName = '',
  locale,
}: {
  id?: string
  /** The text of the field: a colour `#RRGGBB`, empty, or what is being typed. */
  value: string
  onChange: (value: string) => void
  /** The value is the colour read from the firm's site, as the server kept or adjusted it. The
   * consumer drops it as soon as the person types: the help would say the site gave the colour. */
  fromSite?: 'kept' | 'adjusted'
  /** Puts the proposed colour in the field (it is given). */
  onUseProposed: (color: string) => void
  /** Empties the field: the band keeps 1vest's ink. */
  onReset: () => void
  preview?: ReactNode
  /** The colours read from the firm's site, offered in the picker. */
  siteColors?: string[]
  /** The firm's name, on the band of the picker's preview. */
  firmName?: string
} & WithLocale) {
  const autoId = useId()
  const id = givenId ?? autoId
  const [left, setLeft] = useState(false)
  const [picking, setPicking] = useState(false)
  const pick = useRef<HTMLButtonElement>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const close = () => {
    setPicking(false)
    pick.current?.focus()
  }
  const typed = value.trim()
  const firm = adjustFirmColor(typed)
  // A value that is not a colour is said once the field is left, not at each key.
  const wrong = typed !== '' && !firm && left
  // A colour read from the site comes kept or adjusted: the rule keeps it, so nothing is proposed.
  const fix = firm?.adjusted ? firm : undefined
  const help =
    typed === ''
      ? tx('ui.color.none', locale)
      : firm && fromSite
        ? tx(fromSite === 'kept' ? 'ui.color.site' : 'ui.color.adjusted', locale)
        : undefined
  const describedBy = wrong ? `${id}-e` : fix ? `${id}-f` : help ? `${id}-h` : undefined
  const chip = (color: string, label: string) => (
    <span className="iv-colorfield__chip">
      <span className="iv-colorfield__swatch" style={{ background: color }} />
      <span>
        {color.toUpperCase()}
        <small>{label}</small>
      </span>
    </span>
  )
  const field = (
    <div className={cx('iv-field', 'iv-colorfield', wrong && 'iv-field--error')}>
      <label className="iv-field__label" htmlFor={id}>
        {tx('ui.color.label', locale)}
      </label>
      <div className="iv-input">
        <button
          ref={pick}
          type="button"
          className="iv-colorfield__pick"
          aria-haspopup="dialog"
          aria-expanded={picking}
          aria-controls={picking ? `${id}-pick-d` : undefined}
          aria-label={tx('ui.color.pick', locale)}
          onClick={() => setPicking((open) => !open)}
        >
          <span
            className={cx('iv-colorfield__swatch', !isHexColor(typed) && 'is-empty')}
            style={isHexColor(typed) ? { background: typed.toLowerCase() } : undefined}
            aria-hidden="true"
          />
          <Icon name="chevron-down" size="sm" />
        </button>
        <input
          id={id}
          type="text"
          value={value}
          placeholder={tx('ui.color.placeholder', locale)}
          autoComplete="off"
          spellCheck={false}
          maxLength={7}
          aria-describedby={describedBy}
          aria-invalid={wrong || undefined}
          onChange={(event) => {
            setLeft(false)
            onChange(event.target.value)
          }}
          onBlur={() => setLeft(true)}
        />
      </div>
      {wrong ? (
        <p className="iv-field__error" id={`${id}-e`}>
          {tx('ui.color.format', locale)}
        </p>
      ) : fix ? (
        <div className="iv-colorfield__fix" role="status" id={`${id}-f`}>
          <p>{tx('ui.color.fix', locale)}</p>
          <p className="iv-colorfield__pair">
            {chip(fix.original, tx('ui.color.typed', locale))}
            <Icon name="arrow-forward" />
            {chip(fix.color, tx('ui.color.proposed', locale))}
          </p>
          <div className="iv-colorfield__actions">
            <Button variant="secondary" size="sm" onClick={() => onUseProposed(fix.color)}>
              {tx('ui.color.use', locale)}
            </Button>
            <Button variant="tertiary" size="sm" onClick={onReset}>
              {tx('ui.color.reset', locale)}
            </Button>
          </div>
        </div>
      ) : (
        help && (
          <p className="iv-field__help" id={`${id}-h`}>
            {help}
          </p>
        )
      )}
    </div>
  )
  const picker = picking && (
    <ColorPicker
      id={`${id}-pick`}
      value={typed}
      siteColors={siteColors}
      firm={firmName}
      anchor={anchor}
      onCancel={close}
      onValidate={(hex) => {
        setLeft(false)
        onChange(hex)
        close()
      }}
      locale={locale}
    />
  )
  const anchored = (
    <div ref={anchor} className="iv-colorpick-anchor">
      {field}
      {picker}
    </div>
  )
  if (!preview) return anchored
  return (
    <div className="iv-vstack" style={{ gap: 16 }}>
      {anchored}
      <p className="iv-t-footnote iv-muted">{tx('ui.color.preview', locale)}</p>
      {preview}
    </div>
  )
}

// ---------- DocumentBuilder ----------

export type BuilderSection = {
  id: string
  label: string
  on: boolean
  /** At the row's end, after « Monter » and « Descendre » (D2 v163, PAR-71 state 2). */
  badge?: ReactNode
}

/**
 * DocumentBuilder: compose a document by sections: tick, order (drag, or « Monter » and
 * « Descendre » for the keyboard), read the preview, then declare « J'ai relu ce document »:
 * only then do sharing and export become available.
 */
export function DocumentBuilder({
  label,
  title,
  hint,
  sections,
  onChange,
  preview,
  page,
  pages,
  onPage,
  reviewed,
  onReviewed,
  onShare,
  onExport,
  shareLabel,
  shareHasPopup,
  shareBlockedBy,
  aside,
  why,
  blockedBy,
  titleAs: Title = 'h3',
  locale,
}: {
  /** « Dossier de rendez-vous ». */
  label: string
  /** « Sections du dossier ». */
  title: string
  hint: string
  sections: BuilderSection[]
  onChange: (sections: BuilderSection[]) => void
  /** A PagePreview of the current page. */
  preview: ReactNode
  page: number
  pages: number
  onPage: (page: number) => void
  reviewed: boolean
  onReviewed: (value: boolean) => void
  onShare?: () => void
  onExport: () => void
  /** « Partager dans l'espace du client ». */
  shareLabel?: string
  /** « Partager dans l'espace du client » opens a dialog (D2 v167 11 a, a household's members). */
  shareHasPopup?: 'dialog'
  /**
   * The id of what keeps the document from being shared, and only shared (D2 v182 PAR-71 15 f,
   * nobody to share it with; granted on #844): « Partager dans l'espace du client » is closed and
   * described by it; the check and the export are untouched.
   */
  shareBlockedBy?: string
  /** Under the sections, in the side column: « Mot du conseiller » (D2 v153, PAR-71). */
  aside?: ReactNode
  /**
   * The foot's sentence beside « J'ai relu ce document », as D2 v153 writes it: a muted footnote
   * the check and both buttons are described by. Without it, the kit's note under the foot.
   */
  why?: string
  /**
   * The id of what keeps the document from being read, exported or shared (D2 v168 PAR-71 13 a,
   * the banner « Le dossier doit être régénéré »; granted on #569): the check is disabled, and
   * the check and both buttons, closed, are described by it.
   */
  blockedBy?: string
  /** The sections' title level: `h2` under a page's `h1` (D2 v153), `h3` by default. */
  titleAs?: 'h2' | 'h3'
} & WithLocale) {
  const [dragging, setDragging] = useState<string | null>(null)
  const whyId = useId()
  const described = blockedBy ?? (why ? whyId : undefined)
  const move = (from: number, to: number) => {
    if (to < 0 || to >= sections.length) return
    const next = [...sections]
    const [item] = next.splice(from, 1)
    if (item) next.splice(to, 0, item)
    onChange(next)
  }
  const onDrop = (event: DragEvent<HTMLLIElement>, to: number) => {
    event.preventDefault()
    const from = sections.findIndex((s) => s.id === dragging)
    if (from >= 0) move(from, to)
    setDragging(null)
  }
  return (
    <section className="iv-docbuild" aria-label={label}>
      <div className="iv-docbuild__side">
        <Title className="iv-docbuild__title">{title}</Title>
        <p className="iv-docbuild__hint">{hint}</p>
        <ul className="iv-sections">
          {sections.map((section, i) => (
            <li
              key={section.id}
              className={cx(
                'iv-section',
                !section.on && 'iv-section--off',
                dragging === section.id && 'iv-section--dragging',
              )}
              draggable
              onDragStart={() => setDragging(section.id)}
              onDragEnd={() => setDragging(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => onDrop(event, i)}
            >
              <span className="iv-iconbtn iv-section__drag" aria-hidden="true">
                <Icon name="drag" />
              </span>
              <Check
                label={section.label}
                checked={section.on}
                onChange={(event) =>
                  onChange(
                    sections.map((s) =>
                      s.id === section.id ? { ...s, on: event.target.checked } : s,
                    ),
                  )
                }
              />
              <span className="iv-section__move">
                <IconButton
                  icon="chevron-up"
                  label={fill(tx('ui.builder.up', locale), { name: section.label })}
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                />
                <IconButton
                  icon="chevron-down"
                  label={fill(tx('ui.builder.down', locale), { name: section.label })}
                  disabled={i === sections.length - 1}
                  onClick={() => move(i, i + 1)}
                />
              </span>
              {section.badge && <span style={{ marginInlineStart: 'auto' }}>{section.badge}</span>}
            </li>
          ))}
        </ul>
        {aside}
      </div>
      <div className="iv-docbuild__preview">
        {preview}
        <div className="iv-docbuild__pager">
          <IconButton
            icon="chevron-left"
            label={tx('ui.pagination.previous', locale)}
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
          />
          <span>{fill(tx('ui.builder.page', locale), { n: page, total: pages })}</span>
          <IconButton
            icon="chevron-right"
            label={tx('ui.pagination.next', locale)}
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
          />
        </div>
      </div>
      <div className="iv-docbuild__foot">
        <Check
          label={tx('ui.builder.reviewed', locale)}
          checked={reviewed}
          disabled={Boolean(blockedBy)}
          aria-describedby={described}
          onChange={(event) => onReviewed(event.target.checked)}
        />
        {why && (
          <span className="iv-t-footnote iv-muted" id={whyId}>
            {why}
          </span>
        )}
        {onShare && (
          <Button
            variant="secondary"
            disabled={!reviewed || Boolean(blockedBy) || Boolean(shareBlockedBy)}
            aria-describedby={[shareBlockedBy, described].filter(Boolean).join(' ') || undefined}
            aria-haspopup={shareHasPopup}
            onClick={onShare}
          >
            {shareLabel ?? tx('ui.builder.share', locale)}
          </Button>
        )}
        <Button
          icon="download"
          disabled={!reviewed || Boolean(blockedBy)}
          aria-describedby={described}
          onClick={onExport}
        >
          {tx('ui.builder.export', locale)}
        </Button>
        {!why && !reviewed && (
          <p className="iv-note iv-docbuild__why">{tx('ui.builder.why', locale)}</p>
        )}
      </div>
    </section>
  )
}

/**
 * PagePreview: a page of a composed document, on paper (white, ink, a bronze rule) in the three
 * themes, with both brands. A text written with the assistant keeps its IA tag here.
 */
export function PagePreview({
  label,
  firm,
  children,
  foot,
  editable,
  locale,
}: {
  /** « Aperçu de la page 2 ». */
  label: string
  firm?: { name: string; logo?: string }
  children: ReactNode
  foot?: ReactNode
  /**
   * A page whose texts are edited in place (D2 v164 PAR-71 state 2: « Modifier le texte » per
   * section, the field in place of the text): a named group, not an image, since it holds
   * controls, and as tall as its content, never shorter than the A4 page. The kit's components
   * it holds (key figures, a table, bars, a field) take the light theme's tokens: the page stays
   * paper in the three themes.
   */
  editable?: boolean
} & WithLocale) {
  const content = (
    <>
      <div className="iv-pagepreview__brand">
        <Logo locale={locale} />
        {firm && (
          <>
            <i />
            {firm.logo ? (
              <img alt={firm.name} src={firm.logo} style={{ height: 16 }} />
            ) : (
              <b>{firm.name}</b>
            )}
          </>
        )}
      </div>
      {children}
      {foot && <p className="iv-pagepreview__foot">{foot}</p>}
    </>
  )
  return editable ? (
    // biome-ignore lint/a11y/useSemanticElements: the design system's page is a div; a fieldset would make it a form's group
    <div
      className="iv-pagepreview iv-pagepreview--editable"
      role="group"
      aria-label={label}
      data-theme="light"
    >
      {content}
    </div>
  ) : (
    <div className="iv-pagepreview" role="img" aria-label={label}>
      {content}
    </div>
  )
}

// ---------- Demo ----------

/** The banner's « Parcours guidés » (D0 v120, v121, v123): its menu in a free visit. */
export type DemoBannerGuide = {
  onCatalogue: () => void
  onMailbox: () => void
  /** Unread e-mails of the demonstration mailbox: a bronze counter, then « 1 nouvel e-mail ». */
  newMail?: number
  onProgress: () => void
  /** « Revoir la présentation », only once the video's address is set. */
  onVideo?: () => void
  others: { on: boolean; onToggle: (on: boolean) => void }
}

/** DL-05: the journey the visitor plays, named on a second row of the banner. */
export type DemoBannerJourney = {
  name: string
  step: number
  steps: number
  /** « Julien Abadie, conseiller ». */
  who?: string
  onLeave: () => void
}

/**
 * DemoBanner: R10 on every screen of the demo (`demo.banner`, its first sentence in bold), and
 * the current persona with « Changer de profil ». In a free visit, `guide` adds « Parcours
 * guidés » and its menu (D0 v120 to v123: choose a journey, the demonstration mailbox, progress,
 * the video, the DL-13 switch and the visit cookie's sentence); while the switch is on, the
 * banner says so. In a journey (DL-05), R10 stays word for word and a second row, under a bronze
 * rule, names the journey, its step, the role played and « Quitter le parcours ».
 */
export function DemoBanner({
  persona,
  onSwitch,
  guide,
  journey,
  home,
  locale,
}: {
  /** « Camille Vasseur, investisseuse ». */
  persona?: string
  onSwitch?: () => void
  /**
   * The demonstration's home (D0 v149 « Accueil de la démo »): beside « Changer de profil », or
   * before « Parcours guidés » with no profile. None on the home's own site.
   */
  home?: string
  guide?: DemoBannerGuide
  journey?: DemoBannerJourney
} & WithLocale) {
  const text = t('demo.banner', locale)
  const cut = text.indexOf('. ')
  const lead = cut > 0 ? text.slice(0, cut + 1) : text
  const rest = cut > 0 ? text.slice(cut + 1) : ''
  const [menu, setMenu] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const r10 = (
    <>
      <b>{lead}</b>
      {rest}
    </>
  )
  if (journey)
    return (
      <section
        className="iv-demobanner iv-demobanner--journey"
        aria-label={tx('ui.guide.banner', locale)}
      >
        <span className="iv-demobanner__r10">{r10}</span>
        <div className="iv-demobanner__journey">
          <span className="iv-demobanner__jname">
            <GuideTag locale={locale} />
            {tx('ui.guide.banner.journey', locale)}
            <b>{journey.name}</b>
          </span>
          <span className="iv-demobanner__jstep">
            {fill(tx('ui.guide.step', locale), { step: journey.step, steps: journey.steps })}
          </span>
          {journey.who && (
            <span className="iv-demobanner__jwho">
              {tx('ui.guide.banner.who', locale)}
              <b>{journey.who}</b>
            </span>
          )}
          <button
            type="button"
            className="iv-demobanner__switch iv-demobanner__quit"
            onClick={journey.onLeave}
          >
            {tx('ui.guide.menu.leave', locale)}
          </button>
        </div>
      </section>
    )
  const homeLink = home ? (
    // D0 v151: on a phone, beside a profile, a house icon whose label stays in the link, hidden.
    <a
      className="iv-demobanner__switch iv-demobanner__home"
      href={home}
      title={tx('ui.demo.home', locale)}
    >
      <Icon name="home" />
      <span className="iv-demobanner__homelabel">{tx('ui.demo.home', locale)}</span>
    </a>
  ) : null
  const unread = guide?.newMail ?? 0
  const mails =
    unread === 1
      ? tx('ui.guide.newmail.count.one', locale)
      : fill(tx('ui.guide.newmail.count', locale), { n: unread })
  return (
    <div className="iv-demobanner" role="note" aria-label={tx('ui.demo.label', locale)}>
      <span>{r10}</span>
      {guide?.others.on && (
        <span className="iv-demobanner__others">
          <Icon name="visibility" size="sm" />
          {tx('ui.guide.others.shown', locale)}
        </span>
      )}
      {persona && (
        <span className="iv-demobanner__who">
          {/* D0 v147: the name wraps in `__whoname`, which turns on the 2026 layout; a long name
              ends in an ellipsis, said whole by its title. */}
          <span className="iv-demobanner__whoname">
            {tx('ui.demo.profile', locale)} <b title={persona}>{persona}</b>
          </span>
          {homeLink}
          {onSwitch && (
            <button type="button" className="iv-demobanner__switch" onClick={onSwitch}>
              {tx('ui.demo.switch', locale)}
            </button>
          )}
        </span>
      )}
      {!persona && homeLink}
      {guide && (
        <span className="iv-demobanner__guidewrap">
          <button
            ref={button}
            type="button"
            className="iv-demobanner__switch iv-demobanner__guide"
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {tx('ui.guide.banner.menu', locale)}
            {unread > 0 && (
              <>
                <span className="iv-demobanner__count" aria-hidden="true">
                  {unread}
                </span>
                <span className="iv-sr">
                  {unread === 1
                    ? tx('ui.guide.banner.newmail.one', locale)
                    : fill(tx('ui.guide.banner.newmail', locale), { n: unread })}
                </span>
              </>
            )}
            <Icon name={menu ? 'chevron-up' : 'chevron-down'} size="sm" />
          </button>
          {menu && (
            <GuideMenu
              banner
              label={tx('ui.guide.banner.menu', locale)}
              items={[
                {
                  icon: 'arrow-forward',
                  label: tx('ui.guide.menu.choose', locale),
                  onSelect: guide.onCatalogue,
                },
                {
                  icon: 'mail',
                  label: tx('ui.guide.mailbox', locale),
                  onSelect: guide.onMailbox,
                  badge: unread > 0 ? mails : undefined,
                },
                {
                  icon: 'flag',
                  label: tx('ui.guide.menu.progress', locale),
                  onSelect: guide.onProgress,
                },
                ...(guide.onVideo
                  ? [
                      {
                        icon: 'play' as const,
                        label: tx('ui.guide.menu.video', locale),
                        onSelect: guide.onVideo,
                      },
                    ]
                  : []),
              ]}
              others={guide.others}
              note
              onClose={() => {
                setMenu(false)
                button.current?.focus()
              }}
              locale={locale}
            />
          )}
        </span>
      )}
    </div>
  )
}

export type Persona = {
  id: string
  name: string
  role: string
  /** The line on what one sees with this profile (« Six fonds, dossier à jour. »). */
  story: string
  photo?: string
  /**
   * DL-03 (D0 v120): the guided journeys that start from this profile, each a link, and what to
   * try freely with it. Given on one profile, the picker shows them under every profile. With
   * `onStart`, the link starts the journey there (its `href` is where it leads without script).
   */
  guided?: {
    journeys: readonly { kind: JourneyKind; title: string; href: string; onStart?: () => void }[]
    free: readonly string[]
  }
}

/** One section of the picker: one application, its profiles (D0 v99). */
export type PersonaGroup = {
  id: string
  /** The application's name (« Espace investisseur »). */
  title: string
  /** Who one finds there (« Clients particuliers et investisseurs institutionnels »). */
  sub?: string
  /** The application one is in: its section comes first and says « Application ouverte ». */
  open?: boolean
  personas: Persona[]
}

/** A compound name moves whole to the next line, never cut at its hyphen (D0 v99). */
function PersonaName({ name }: { name: string }) {
  const words = name.split(' ')
  return (
    <span className="iv-persona__name">
      {words.map((word, i) => {
        const space = i < words.length - 1 ? ' ' : ''
        return word.includes('-') ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the words of one name, in their order
          <span key={i}>
            <span className="iv-nowrap">{word}</span>
            {space}
          </span>
        ) : (
          `${word}${space}`
        )
      })}
    </span>
  )
}

/** DL-03 under one profile: its guided journeys, or « Aucun parcours… », then what to try freely. */
function PersonaJourneys({ persona, locale }: { persona: Persona } & WithLocale) {
  const journeys = persona.guided?.journeys ?? []
  const free = persona.guided?.free ?? []
  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of links under a profile, not a form group
    <div
      className="iv-persona__journeys"
      role="group"
      aria-label={fill(tx('ui.guide.persona.for', locale), { name: persona.name })}
    >
      <p className="iv-persona__jhead">
        <GuideTag locale={locale} />
        {tx('ui.guide.persona.journeys', locale)}
      </p>
      {journeys.length > 0 ? (
        <>
          <ul className="iv-persona__jlist iv-jlist">
            {journeys.map((j) => (
              <li key={j.href}>
                <a
                  className="iv-persona__jlink"
                  href={j.href}
                  onClick={
                    j.onStart
                      ? (event) => {
                          event.preventDefault()
                          j.onStart?.()
                        }
                      : undefined
                  }
                >
                  <JourneyKindTag kind={j.kind} locale={locale} />
                  <span className="iv-jlink__title">{j.title}</span>
                  <Icon name="arrow-forward" size="sm" />
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="iv-persona__jnone">{tx('ui.guide.persona.none', locale)}</p>
      )}
      {free.length > 0 && (
        <>
          <p className="iv-persona__jhead iv-persona__jhead--free">
            {tx('ui.guide.persona.free', locale)}
          </p>
          <ul className="iv-persona__free">
            {free.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

/**
 * PersonaPicker (D0 v99): the demo profiles, the same list in the three applications, in one
 * section per application, each named by its `h3`, the open one first with « Application
 * ouverte ». A card is a button; the current profile is `aria-current` and says « Profil en
 * cours ». The application's badge no longer sits on the card: the section says it.
 */
export function PersonaPicker({
  groups,
  current,
  onPick,
  locale,
}: {
  groups: PersonaGroup[]
  current?: string
  onPick: (id: string) => void
} & WithLocale) {
  const id = useId()
  return (
    <div className="iv-profiles">
      {groups.map((group) => {
        const title = `${id}-${group.id}`
        const guided = groups.some((g) => g.personas.some((p) => p.guided))
        return (
          <section key={group.id} className="iv-profiles__group" aria-labelledby={title}>
            <div className="iv-profiles__head">
              <h3 className="iv-profiles__title" id={title}>
                {group.title}
              </h3>
              {group.open && <Badge>{tx('ui.persona.open', locale)}</Badge>}
              {group.sub && <p className="iv-profiles__sub">{group.sub}</p>}
            </div>
            <ul
              className={cx('iv-personas', guided && 'iv-personas--guided')}
              aria-labelledby={title}
            >
              {group.personas.map((persona) => {
                const mine = persona.id === current
                return (
                  <li key={persona.id} className={guided ? 'iv-persona__wrap' : undefined}>
                    <button
                      type="button"
                      className="iv-persona iv-persona--row"
                      aria-current={mine || undefined}
                      onClick={() => onPick(persona.id)}
                    >
                      <Avatar name={persona.name} src={persona.photo} decorative />
                      <span className="iv-persona__text">
                        <PersonaName name={persona.name} />
                        <span className="iv-persona__role">{persona.role}</span>
                        <span className="iv-persona__what">{persona.story}</span>
                        {mine && (
                          <span className="iv-persona__current">
                            <Icon name="check" size="sm" />
                            {tx('ui.persona.current', locale)}
                          </span>
                        )}
                      </span>
                    </button>
                    {guided && <PersonaJourneys persona={persona} locale={locale} />}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

/**
 * MobileAppCard: the invitation to follow the file on the phone: a demonstration QR code at
 * desktop width, a button on a phone; hidden, it comes back only after a delay. On a phone (D1
 * v239 `MAccueilApplication`, #397) `href` makes the button « Obtenir l'application », a link to
 * the demonstration's invitation page; without it the button opens `onOpen`. Hidden
 * (`AccueilApplicationMasquee`), the line is a status, and `onUndo` adds « Annuler ». The focus
 * follows the reader's action: to « Annuler » once hidden, to the close button once back.
 */
export function MobileAppCard({
  id,
  title,
  children,
  sub,
  href,
  onOpen,
  onHide,
  onUndo,
  hidden,
  hiddenText,
  qr,
  locale,
}: {
  id: string
  title: ReactNode
  children: ReactNode
  /** The card's QR code, a real one once the app's install address exists (#1107); else the demo's. */
  qr?: ReactNode
  /** « Application disponible sur invitation. » */
  sub?: ReactNode
  /** The demonstration's invitation page, the phone's button (a BO-94 parameter, #603). */
  href?: string
  onOpen?: () => void
  onHide?: () => void
  /** « Annuler » on the hidden line: the card comes back. */
  onUndo?: () => void
  hidden?: boolean
  /** « Carte masquée pendant 30 jours. » */
  hiddenText?: ReactNode
} & WithLocale) {
  const box = useRef<HTMLElement>(null)
  // Set by the reader's own click, so a card hidden at load never takes the focus.
  const acted = useRef(false)
  useEffect(() => {
    if (!acted.current) return
    acted.current = false
    box.current
      ?.querySelector<HTMLElement>(hidden ? '.iv-proposed__undo' : '.iv-appcard__close')
      ?.focus()
  }, [hidden])
  if (hidden)
    return (
      <section className="iv-appcard iv-appcard--off" role="status" ref={box}>
        <p>
          {hiddenText}
          {onUndo && (
            <>
              {' '}
              <TextButton
                onClick={() => {
                  acted.current = true
                  onUndo()
                }}
              >
                {tx('ui.appcard.undo', locale)}
              </TextButton>
            </>
          )}
        </p>
      </section>
    )
  return (
    <section className="iv-appcard" aria-labelledby={id} ref={box}>
      {qr ?? <DemoQr seed={id} locale={locale} />}
      <div className="iv-appcard__text">
        <h3 className="iv-appcard__title" id={id}>
          {title}
        </h3>
        <p>{children}</p>
        {sub && <p className="iv-appcard__sub">{sub}</p>}
        {href ? (
          <ButtonLink
            variant="secondary"
            size="sm"
            icon="smartphone"
            className="iv-appcard__open"
            href={href}
          >
            {tx('ui.appcard.get', locale)}
          </ButtonLink>
        ) : (
          onOpen && (
            <Button
              variant="secondary"
              icon="smartphone"
              className="iv-appcard__open"
              onClick={onOpen}
            >
              {tx('ui.appcard.open', locale)}
            </Button>
          )
        )}
      </div>
      {onHide && (
        <IconButton
          icon="close"
          label={tx('ui.appcard.hide', locale)}
          className="iv-appcard__close"
          onClick={() => {
            acted.current = true
            onHide()
          }}
        />
      )}
    </section>
  )
}

// ---------- IllustrationSlot ----------

export type IlluState = 'idle' | 'progress' | 'resolved'

/**
 * The stand-in object of the design system (a sheet with lines and a tick), drawn to the SVG
 * contract: `base`, `work` and `resolved` parts, classes `ln` and `ac`, `pathLength="1"`.
 */
export function PlaceholderObject() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <path
        className="ln"
        d="M34 18h38l18 18v62a4 4 0 0 1-4 4H34a4 4 0 0 1-4-4V22a4 4 0 0 1 4-4z"
      />
      <path className="ln" d="M72 18v18h18" />
      <path className="ln" d="M42 50h30M42 62h36" />
      <path className="ln" d="M42 74h36M42 86h22" data-part="work" pathLength={1} />
      <path className="ac" d="M46 80l10 10 22-24" data-part="resolved" pathLength={1} />
    </svg>
  )
}

/**
 * IllustrationSlot: the place of an action illustration in three states (`idle`, `progress`,
 * `resolved`), at 120, 72 or 40 px. The objects come separately; the stand-in is used until then.
 */
export function IllustrationSlot({
  state = 'idle',
  size = 'lg',
  children,
}: {
  state?: IlluState
  size?: 'lg' | 'md' | 'sm'
  /** The object's SVG, to the contract; the stand-in otherwise. */
  children?: ReactNode
}) {
  return (
    <span className={cx('iv-illu', size !== 'lg' && `iv-illu--${size}`)} data-state={state}>
      {children ?? <PlaceholderObject />}
    </span>
  )
}

/** IlluHead: an illustration above a title and its sentence. */
export function IlluHead({
  state,
  illustration,
  title,
  children,
  center,
}: {
  state?: IlluState
  illustration?: ReactNode
  title: ReactNode
  children?: ReactNode
  center?: boolean
}) {
  return (
    <div className={cx('iv-illuhead', center && 'iv-illuhead--center')}>
      <IllustrationSlot state={state}>{illustration}</IllustrationSlot>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  )
}

/** Outcome: a confirmation card with its 72 px illustration. */
export function Outcome({
  state,
  illustration,
  title,
  children,
}: {
  state?: IlluState
  illustration?: ReactNode
  title: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="iv-outcome" role={state === 'progress' ? 'status' : undefined}>
      <IllustrationSlot state={state} size="md">
        {illustration}
      </IllustrationSlot>
      <div className="iv-outcome__text">
        <p className="iv-outcome__title">{title}</p>
        {children && <p>{children}</p>}
      </div>
    </div>
  )
}

/** Notification: a row of the notifications list, never holding an amount, a fund or a document name. */
export function Notification({
  href,
  state,
  illustration,
  children,
  when,
  read,
  inPanel,
  locale,
}: {
  href: string
  state?: IlluState
  illustration?: ReactNode
  children: ReactNode
  /** « Il y a 2 heures ». */
  when: ReactNode
  /**
   * Already read (D0 v26): flat, a line in place of the shadow, its text at normal weight. An
   * unread one starts with « Non lue. » for screen readers, since the weight is not read.
   */
  read?: boolean
  /**
   * A row of AccountMenu's notifications panel (D0 v85): flat, no chevron; an unread one ends
   * with an 8 px dot.
   */
  inPanel?: boolean
} & WithLocale) {
  return (
    <a className={cx('iv-notif', read && 'iv-notif--read')} href={href}>
      <IllustrationSlot state={state} size="sm">
        {illustration}
      </IllustrationSlot>
      <span className="iv-notif__text">
        {!read && <span className="iv-sr">{tx('ui.notif.unread', locale)}</span>}
        {children}
        <small>{when}</small>
      </span>
      {!inPanel ? (
        <Icon name="chevron-right" />
      ) : (
        !read && <span className="iv-notif__dot" aria-hidden="true" />
      )}
    </a>
  )
}
