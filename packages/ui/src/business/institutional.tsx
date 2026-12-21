'use client'

import { type ElementType, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { Button, IconButton } from '../app/actions'
import { KeyValue } from '../app/content'
import { Avatar } from '../app/feedback'
import { cx, fill, Icon, tx, type WithLocale } from '../core'
import { type GraphEdge, type GraphNode, layoutGraph } from '../helpers'
import type { IconName } from '../icons'

/** AiTag: « IA », the mark of anything the assistant proposed. */
export function AiTag({ locale }: WithLocale) {
  const name = tx('ui.ai.name', locale)
  return (
    <span className="iv-aitag" title={name}>
      <abbr title={name}>{tx('ui.ai.short', locale)}</abbr>
    </span>
  )
}

/** Scope: the round mark of a perimeter (group, entity, subscription). */
export function Scope({ icon }: { icon: IconName }) {
  return (
    <span className="iv-scope">
      <Icon name={icon} />
    </span>
  )
}

// ---------- OwnershipGraph ----------

/** The reading of links names its subject in the legend (D0 v51); the holdings have none. */
type GraphReading =
  | { links?: false; subjectLabel?: undefined }
  | {
      /** The reading of a person's or a group's links (D0 v49). */
      links: true
      /** The legend's name of the subject: « Le groupe de cette fiche », « Cette personne ». */
      subjectLabel: string
    }

/**
 * OwnershipGraph: who holds what, as what and how much, up to the natural persons. Proposed
 * nodes and links are dashed with the IA tag until validated; the beneficial owner and its chain
 * stand out. Under 600 px the same structure is a nested list. The canvas grows with the graph
 * (kit change, asked by D1: the design draws a fixed 780 × 440).
 *
 * `links` (D0 v49, legend of v51): the same drawing reads who is linked to what, for a person
 * (BO-31) or a group (BO-32). Nothing changes here: each node with an `href` is a link
 * (`a.iv-node`) to the sheet of what it shows; a subscription is a `sub` node, its state in words;
 * an edge's label is a person's role or the amount subscribed. No beneficial owner, no proposal.
 * Two nodes of one row are tied by a level line. The legend names the subject (`subjectLabel`,
 * « Le groupe de cette fiche »), a person or an entity, a subscription. The phone's list then
 * reads down from the subject.
 */
export function OwnershipGraph({
  label,
  nodes,
  edges,
  subject,
  selected,
  onSelect,
  tools,
  status,
  legend,
  proposedLegend,
  validatedLegend,
  uboLegend,
  links,
  subjectLabel,
  linkAs: As = 'a',
  list,
  locale,
}: {
  label: string
  nodes: GraphNode[]
  edges: GraphEdge[]
  /** The subscriber, root of the phone list. */
  subject: string
  selected?: string
  onSelect?: (id: string) => void
  /** In edit mode: the title, « Ajouter… » and the zoom buttons. */
  tools?: ReactNode
  /**
   * A status line under the tools, announced once (D1 (suite) v30 2 a: « Lecture des documents :
   * les liens trouvés apparaîtront en pointillés, à valider. »).
   */
  status?: ReactNode
  /**
   * The legend's last line: « Le détenteur est au-dessus de ce qu'il détient. »; several, each its
   * own item (D1 suite v50: « À corriger : hors du calcul » before it).
   */
  legend?: ReactNode | ReactNode[]
  /**
   * The legend's dashed line when more than proposals are dashed (D3 v224: « Proposé ou
   * déclaré, à décider »); none: « Proposé, à valider ».
   */
  proposedLegend?: ReactNode
  /** The legend's solid line when the team's declared links are solid too (D1 suite v50: « Déclaré ou validé »); none: « Validé ». */
  validatedLegend?: ReactNode
  /** In place of the kit's « Bénéficiaire effectif et sa chaîne » (D1 v269: « Candidat … »). */
  uboLegend?: ReactNode
  linkAs?: ElementType
  /**
   * The list shown under 600 px in place of the drawing, its own `.iv-graphlist`, when a screen
   * draws one of its own (D3 v218 `BO-42-graphe-390`). None: the kit's list from the subject.
   */
  list?: ReactNode
} & GraphReading &
  WithLocale) {
  const { width, height, placed, lines } = layoutGraph(nodes, edges)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  // The holders of a link still to decide (`data-undecided`), whatever their own state draws: a
  // beneficial owner, a node with other links validated. The guide finds them by it (J7, the
  // replay after #1304, where one such link was left behind a node drawn as validated).
  const undecided = new Set(edges.filter((e) => e.state === 'proposed').map((e) => e.from))
  // The list climbs from the subject to its holders; in the reading of links it reads down from
  // the subject and follows every link, either way, so that each node of the drawing is read.
  const next = (id: string) =>
    links
      ? edges.flatMap((edge) =>
          edge.from === id
            ? [{ edge, other: edge.to }]
            : edge.to === id
              ? [{ edge, other: edge.from }]
              : [],
        )
      : edges.filter((edge) => edge.to === id).map((edge) => ({ edge, other: edge.from }))
  // A link between two siblings is told once, under the first of the two.
  const told = new Set<GraphEdge>()
  const line = (edge: GraphEdge, node: GraphNode, under?: ReactNode) => (
    <li key={`${edge.from}-${edge.to}`} className={cx(node.state === 'proposed' && 'is-proposed')}>
      <div>
        {node.state === 'proposed' && node.ai !== false && <AiTag locale={locale} />}
        <b>{node.href ? <As href={node.href}>{node.name}</As> : node.name}</b>
        <span>{edge.label}</span>
        <small>
          {node.kind.label}
          {node.flag && (
            <>
              {' · '}
              {node.flag}
            </>
          )}
        </small>
      </div>
      {under}
    </li>
  )
  const branch = (id: string, seen: Set<string>, near = new Set<string>()): ReactNode => {
    const around = next(id)
    const list = around.filter(({ other }) => !seen.has(other))
    // In the reading of links a sibling is not read again under its sibling (a person beside the
    // entity the person signs for), but the link between them is: its label, under the first one,
    // with nothing under it. A holder of two holders is read under each, as before.
    const ties = links ? around.filter(({ edge, other }) => near.has(other) && !told.has(edge)) : []
    for (const { edge } of ties) told.add(edge)
    if (list.length === 0 && ties.length === 0) return null
    const siblings = links ? list.map(({ other }) => other) : []
    return (
      <ul>
        {list.map(({ edge, other }) => {
          const node = byId.get(other)
          if (!node) return null
          const others = new Set(siblings.filter((sibling) => sibling !== node.id))
          return line(edge, node, branch(node.id, new Set([...seen, ...siblings, node.id]), others))
        })}
        {ties.map(({ edge, other }) => {
          const node = byId.get(other)
          return node ? line(edge, node) : null
        })}
      </ul>
    )
  }
  const root = byId.get(subject)
  return (
    <>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling drawing takes the focus */}
      {/* biome-ignore lint/a11y/useSemanticElements: a drawing, not a form group */}
      <div className="iv-graph" role="group" aria-label={label} tabIndex={0}>
        {tools && <div className="iv-graph__tools">{tools}</div>}
        {status && (
          <p className="iv-t-footnote iv-graph__status" role="status">
            {status}
          </p>
        )}
        <div className="iv-graph__canvas" style={{ width, height }}>
          <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
            {lines.map(({ edge, d }) => (
              <path
                key={`${edge.from}-${edge.to}`}
                className={cx(
                  'edge',
                  edge.state && edge.state !== 'validated' && `edge--${edge.state}`,
                )}
                d={d}
              />
            ))}
          </svg>
          {placed.map((node) => {
            const className = cx(
              'iv-node',
              node.state && node.state !== 'validated' && `iv-node--${node.state}`,
            )
            const style = { left: node.x, top: node.y }
            const content = (
              <>
                <span className="iv-node__name">{node.name}</span>
                <span className="iv-node__kind">
                  <Icon name={node.kind.icon} />
                  {node.kind.label}
                </span>
                {(node.flag || node.state === 'proposed') && (
                  <span className="iv-node__flag">
                    {node.state === 'proposed' && node.ai !== false && <AiTag locale={locale} />}
                    {node.state === 'ubo' && <Icon name="check-circle" />}
                    {node.state === 'incomplete' && <Icon name="warning" />}
                    {node.state === 'proposed' && node.ai !== false && ' '}
                    {node.flag}
                  </span>
                )}
              </>
            )
            return node.href ? (
              <As key={node.id} className={className} style={style} href={node.href}>
                {content}
              </As>
            ) : (
              <button
                key={node.id}
                type="button"
                className={className}
                style={style}
                aria-pressed={onSelect ? node.id === selected : undefined}
                data-undecided={undecided.has(node.id) || undefined}
                onClick={() => onSelect?.(node.id)}
              >
                {content}
              </button>
            )
          })}
          {lines.map(({ edge, labelAt }) =>
            edge.label === '' ? null : (
              <span
                key={`${edge.from}-${edge.to}-l`}
                className={cx(
                  'iv-edge-label',
                  edge.state === 'proposed' && 'iv-edge-label--proposed',
                )}
                style={{ left: labelAt.x, top: labelAt.y }}
              >
                {edge.label}
              </span>
            ),
          )}
        </div>
        <p className="iv-graph__legend">
          {links ? (
            <>
              <span>
                <i className="is-subject" />
                {subjectLabel}
              </span>
              <span>
                <i />
                {tx('ui.graph.party', locale)}
              </span>
              <span>
                <i className="is-sub" />
                {tx('ui.graph.sub', locale)}
              </span>
            </>
          ) : (
            <>
              <span>
                <i />
                {validatedLegend ?? tx('ui.graph.validated', locale)}
              </span>
              <span>
                <i className="is-proposed" />
                {proposedLegend ?? tx('ui.graph.proposed', locale)}
              </span>
              <span>
                <i className="is-ubo" />
                {uboLegend ?? tx('ui.graph.ubo', locale)}
              </span>
            </>
          )}
          {Array.isArray(legend)
            ? legend.map((item, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the legend's items never move
                <span key={i}>{item}</span>
              ))
            : legend && <span>{legend}</span>}
        </p>
      </div>
      {list ??
        (root && (
          // biome-ignore lint/a11y/useSemanticElements: a nested list, not a form group
          <div className="iv-graphlist" aria-label={label} role="group">
            <ul>
              <li>
                <div>
                  <b>{root.href ? <As href={root.href}>{root.name}</As> : root.name}</b>
                  <small>{root.kind.label}</small>
                </div>
                {branch(root.id, new Set([root.id]))}
              </li>
            </ul>
          </div>
        ))}
    </>
  )
}

/** Proposal: one proposal of the assistant beside the graph, with its source and three choices. */
export function Proposal({
  title,
  children,
  source,
  actions,
  error,
  locale,
}: {
  title: ReactNode
  children: ReactNode
  /** « Lu sur : statuts de la SC, page 4. » */
  source: ReactNode
  /** None when the reading is already in the fields (D3 v127 `BO-21-saisir-envoye`). */
  actions?: ReactNode
  /**
   * A refusal of the person's choice, between the summary and the source, read out at once (D3
   * v149 `BO-46-copilote-etats`, state 6). None draws the card as before.
   */
  error?: ReactNode
} & WithLocale) {
  return (
    <div className="iv-proposal">
      <p className="iv-proposal__head">
        <AiTag locale={locale} />
        {title}
      </p>
      <p>{children}</p>
      {error && (
        <p className="iv-field__error" role="alert">
          {error}
        </p>
      )}
      <p className="iv-proposal__src">{source}</p>
      {actions && <div className="iv-proposal__actions">{actions}</div>}
    </div>
  )
}

// ---------- EntitySwitcher ----------

export type Perimeter = {
  id: string
  icon: IconName
  name: string
  /** « Tout le groupe · 2 entités », « Signataire ». */
  sub: string
  group: string
}

/**
 * EntitySwitcher: the perimeter the person works in (the group, one entity). A menu of radio
 * items; with one perimeter only, a plain block, and the end of a limited access under it. In a
 * side menu it goes in SideNav's `scope` (D0 v17): folded, it shrinks to its pictogram with its
 * name as a tooltip, and its menu opens to the right; the plain block then takes focus, so its
 * tooltip is reachable, and says the end of access there (`untilShort`, or else `until`), since
 * the line under it no longer fits. SideNav passes `folded`.
 */
export function EntitySwitcher({
  label,
  perimeters,
  value,
  onChange,
  until,
  untilShort,
  folded,
}: {
  /** « Périmètre ». */
  label: string
  perimeters: Perimeter[]
  value: string
  onChange?: (id: string) => void
  /** « Accès limité à cette souscription, jusqu'au 31/03/2027 ». */
  until?: ReactNode
  /**
   * « Accès jusqu'au 31/03/2027 » (D0's preview): the tooltip's third line when the side menu is
   * folded. Without it, the tooltip says `until`.
   */
  untilShort?: ReactNode
  /** In a folded side menu (set by SideNav): the plain block takes focus for its tooltip. */
  folded?: boolean
} & WithLocale) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const current = perimeters.find((p) => p.id === value) ?? perimeters[0]
  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        // Escape closes the menu and gives focus back to its button (D0, EntitySwitcher).
        if (event.key !== 'Escape') return
        // Used: a panel that hears Escape on the page (FormPanel) leaves it (`freeKey`).
        event.preventDefault()
        setOpen(false)
        root.current?.querySelector<HTMLElement>('.iv-entityswitch__btn')?.focus()
      } else if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    root.current?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]')?.focus()
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  if (!current) return null
  const face = (p: Perimeter, short?: ReactNode) => (
    <>
      <Scope icon={p.icon} />
      <span className="iv-entityswitch__label">
        <b>{p.name}</b>
        <small>{p.sub}</small>
        {short && <small className="iv-entityswitch__until">{short}</small>}
      </span>
    </>
  )
  const single = perimeters.length < 2 || !onChange
  const groups = [...new Set(perimeters.map((p) => p.group))]
  return (
    <div className="iv-entityswitch" ref={root}>
      {single ? (
        <div
          className="iv-entityswitch__btn iv-entityswitch__btn--static"
          tabIndex={folded ? 0 : undefined}
        >
          {face(current, untilShort ?? until)}
        </div>
      ) : (
        <button
          type="button"
          className="iv-entityswitch__btn"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {face(current)}
          <Icon name="chevron-down" />
        </button>
      )}
      {open && !single && (
        <div className="iv-menu" role="menu" aria-label={label}>
          {groups.map((group) => (
            // biome-ignore lint/a11y/useSemanticElements: a group of menu items (ARIA menu pattern)
            <div key={group} role="group" aria-label={group}>
              <p className="iv-menu__group" aria-hidden="true">
                {group}
              </p>
              {perimeters
                .filter((p) => p.group === group)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={p.id === value}
                    onClick={() => {
                      onChange?.(p.id)
                      setOpen(false)
                      root.current?.querySelector<HTMLElement>('.iv-entityswitch__btn')?.focus()
                    }}
                  >
                    {face(p)}
                    <Icon name="check" />
                  </button>
                ))}
            </div>
          ))}
        </div>
      )}
      {until && (
        <p className="iv-until">
          <Icon name="clock" />
          {until}
        </p>
      )}
    </div>
  )
}

// ---------- RightsTable, roles, WhoSees ----------

export type AccessRole = 'reader' | 'preparer' | 'signatory' | 'admin'

const roleIcon: Record<AccessRole, IconName> = {
  reader: 'visibility',
  preparer: 'edit',
  signatory: 'signature',
  admin: 'key',
}

/** RoleTag: one of the four access roles of an institutional team. */
export function RoleTag({ access, locale }: { access: AccessRole } & WithLocale) {
  return (
    <span className="iv-role">
      <Icon name={roleIcon[access]} />
      {tx(`ui.role.${access}`, locale)}
    </span>
  )
}

export type PersonRole = 'legal_rep' | 'signatory' | 'ubo' | 'contact'

const personRoleIcon: Record<PersonRole, IconName> = {
  legal_rep: 'gavel',
  signatory: 'signature',
  ubo: 'graph',
  contact: 'mail',
}

export type PersonRoleItem = {
  kind: PersonRole
  /** A role waiting for a document, and why: « pouvoirs en cours de contrôle ». */
  pending?: string
}

/**
 * PersonRoles (D0 v23, INV-64): what a person is for the entity, a list named « Rôles dans
 * l'entité » of bordered tags, an icon and a word each. A pending role is dashed and says why in
 * words. Never the four access roles (`RoleTag`), which say what a person may do in the portal.
 */
export function PersonRoles({ roles, locale }: { roles: PersonRoleItem[] } & WithLocale) {
  return (
    <ul className="iv-roletags" aria-label={tx('ui.person_role.list', locale)}>
      {roles.map((role) => (
        <li
          key={`${role.kind}-${role.pending ?? ''}`}
          className={cx('iv-roletag', role.pending !== undefined && 'iv-roletag--pending')}
        >
          <Icon name={personRoleIcon[role.kind]} />
          {role.pending === undefined ? (
            tx(`ui.person_role.${role.kind}`, locale)
          ) : (
            <span>{`${tx(`ui.person_role.${role.kind}`, locale)} · ${role.pending}`}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * PersonNeed (D0 v23, `.iv-personcard__need`): what a person still lacks, in words, and
 * « Fournir ». In a PersonCard, or in the open FoldCard of a person (D0 v36). A piece refused
 * (D1 (suite) v32 `PersonnesPieceRefusee`) draws it with the error icon and a secondary
 * « Remplacer » that opens the drop zone in place, so it says whether that zone is open.
 */
export function PersonNeed({
  children,
  onAction,
  replace,
  locale,
}: {
  children: ReactNode
  onAction?: () => void
  /** The refused piece's variant: « Remplacer », its zone open or not. */
  replace?: { label: string; expanded: boolean }
} & WithLocale) {
  return (
    <div className="iv-personcard__need">
      <span>
        <Icon name={replace ? 'error' : 'warning'} />
        <span>{children}</span>
      </span>
      {replace ? (
        <Button variant="secondary" size="sm" aria-expanded={replace.expanded} onClick={onAction}>
          {replace.label}
        </Button>
      ) : (
        <Button size="sm" onClick={onAction}>
          {tx('ui.person.provide', locale)}
        </Button>
      )}
    </div>
  )
}

/**
 * PersonCard (D0 v23, INV-64): a person linked to an entity, named by their name, with their
 * roles in it, the facts as stacked key and value pairs (identity document, holding from the
 * graph, politically exposed person), what is missing with its action, and « Modifier ». Several
 * cards sit in `People`. The holding comes from the graph and is not edited here.
 */
export function PersonCard({
  name,
  fn,
  roles,
  facts,
  need,
  onActions,
  onEdit,
  onRemove,
  removeLabel,
  locale,
}: {
  name: string
  /** The person's function in the entity: « Président ». */
  fn: ReactNode
  roles: PersonRoleItem[]
  facts: { label: ReactNode; value: ReactNode; key?: string }[]
  /** What is missing; its button is « Fournir » (D0 v23). */
  need?: { text: ReactNode; onAction?: () => void }
  onActions?: () => void
  onEdit?: () => void
  /**
   * A card its author may take off (D2 v215 `PAR-22-societe-saisie` 7, « Retirer »): a second
   * button beside « Modifier », named by the screen.
   */
  onRemove?: () => void
  removeLabel?: string
} & WithLocale) {
  const id = useId()
  return (
    <article className="iv-personcard" aria-labelledby={id}>
      <div className="iv-personcard__head">
        <Avatar name={name} decorative />
        <div className="iv-personcard__id">
          <h3 className="iv-personcard__name" id={id}>
            {name}
          </h3>
          <span className="iv-personcard__fn">{fn}</span>
        </div>
        {onActions && (
          <IconButton
            icon="more"
            label={fill(tx('ui.person.actions', locale), { name })}
            onClick={onActions}
          />
        )}
      </div>
      <PersonRoles roles={roles} locale={locale} />
      <KeyValue items={facts} stacked />
      {need && (
        <PersonNeed onAction={need.onAction} locale={locale}>
          {need.text}
        </PersonNeed>
      )}
      {(onEdit || onRemove) && (
        <div className="iv-personcard__foot">
          {onEdit && (
            <Button variant="secondary" size="sm" onClick={onEdit}>
              {tx('ui.edit', locale)}
            </Button>
          )}
          {onRemove && removeLabel && (
            <Button variant="tertiary" size="sm" onClick={onRemove}>
              {removeLabel}
            </Button>
          )}
        </div>
      )}
    </article>
  )
}

/** People: person cards in columns of 300 px at least, one per line under 600 px. */
export function People({ children }: { children: ReactNode }) {
  return <div className="iv-people">{children}</div>
}

/** Who: a person with their initials and their function. */
export function Who({ name, sub }: { name: string; sub?: ReactNode }) {
  return (
    <span className="iv-who">
      <Avatar name={name} size="sm" decorative />
      <span>
        <b>{name}</b>
        {sub && <small>{sub}</small>}
      </span>
    </span>
  )
}

export type TeamMember = {
  id: string
  name: string
  title: string
  role: AccessRole
  scope: { icon: IconName; label: string }
  /** « Jusqu'au 31/03/2027 », or none. */
  until?: string
}

/**
 * RightsTable: the team and its rights: person, role, perimeter, end of access, actions. Under
 * 600 px each person is a card (`.iv-rights`, D0 v23): the name first, the actions at the top
 * end, then each value under its label.
 */
export function RightsTable({
  id,
  caption,
  note,
  members,
  onActions,
  locale,
}: {
  id: string
  caption: ReactNode
  note?: ReactNode
  members: TeamMember[]
  onActions?: (member: TeamMember) => void
} & WithLocale) {
  const headers = {
    person: tx('ui.rights.person', locale),
    role: tx('ui.rights.role', locale),
    scope: tx('ui.rights.scope', locale),
    until: tx('ui.rights.until', locale),
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap" role="region" aria-labelledby={id} tabIndex={0}>
      <table className="iv-datatable iv-datatable--stack iv-rights">
        <caption id={id}>
          {caption}
          {note && <small>{note}</small>}
        </caption>
        <thead>
          <tr>
            <th scope="col">{headers.person}</th>
            <th scope="col">{headers.role}</th>
            <th scope="col">{headers.scope}</th>
            <th scope="col">{headers.until}</th>
            <th scope="col">
              <span className="iv-sr">{tx('ui.queue.actions', locale)}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <tr key={member.id}>
              <td data-label={headers.person}>
                <Who name={member.name} sub={member.title} />
              </td>
              <td data-label={headers.role}>
                <RoleTag access={member.role} locale={locale} />
              </td>
              <td data-label={headers.scope}>
                <span className="iv-role iv-role--scope">
                  <Icon name={member.scope.icon} />
                  {member.scope.label}
                </span>
              </td>
              <td data-label={headers.until}>
                {member.until ? (
                  <span className="iv-until">
                    <Icon name="clock" />
                    {member.until}
                  </span>
                ) : (
                  <span className="iv-muted">{tx('ui.rights.no_end', locale)}</span>
                )}
              </td>
              <td>
                {onActions && (
                  <IconButton
                    icon="more"
                    label={fill(tx('ui.person.actions', locale), { name: member.name })}
                    onClick={() => onActions(member)}
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export type WhoSeesRow = {
  key: string
  /** A Who (per object), or the object itself with its Scope (per person, kit change asked by D1 and D3). */
  lead: ReactNode
  can: { icon: IconName; text: ReactNode }
  why: { icon: IconName; text: ReactNode }
}

/**
 * WhoSees: who sees an object and why (per object), or what a person sees and why (per person,
 * the same classes). `not` names who does not see it, and that 1vest's teams see the file to
 * process it.
 */
export function WhoSees({
  id,
  title,
  subject,
  rows,
  not,
}: {
  id: string
  title: ReactNode
  subject:
    | { icon: IconName; title: ReactNode; sub?: ReactNode }
    | { person: string; sub?: ReactNode }
  rows: WhoSeesRow[]
  not?: ReactNode
}) {
  return (
    <section className="iv-whosees" aria-labelledby={id}>
      <h3 className="iv-whosees__title" id={id}>
        {title}
      </h3>
      <p className="iv-whosees__what">
        {'person' in subject ? (
          <Who name={subject.person} sub={subject.sub} />
        ) : (
          <>
            <Scope icon={subject.icon} />
            <span>
              <b>{subject.title}</b>
              {subject.sub}
            </span>
          </>
        )}
      </p>
      <ul className="iv-whosees__list">
        {rows.map((row) => (
          <li key={row.key}>
            {row.lead}
            <span className="iv-can">
              <Icon name={row.can.icon} />
              {row.can.text}
            </span>
            <span className="iv-whosees__why">
              <Icon name={row.why.icon} />
              {row.why.text}
            </span>
          </li>
        ))}
      </ul>
      {not && <p className="iv-whosees__not">{not}</p>}
    </section>
  )
}

/** The object of a per-person WhoSees row (`.iv-whosees__obj`, D0 v23). */
export function WhoSeesObject({
  icon,
  title,
  sub,
}: {
  icon: IconName
  title: ReactNode
  sub?: ReactNode
}) {
  return (
    <span className="iv-whosees__obj">
      <Scope icon={icon} />
      <span>
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
    </span>
  )
}
