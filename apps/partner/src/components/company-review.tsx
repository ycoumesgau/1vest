'use client'

import { type Locale, t } from '@1vest/i18n'
import {
  Badge,
  Button,
  type GraphEdge,
  type GraphNode,
  type JourneyStep,
  KeyValue,
  Mark,
  OwnershipGraph,
  People,
  PersonCard,
  type PersonRoleItem,
  StatusBanner,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useState, useTransition } from 'react'
import { removeCompanyPerson } from '../app/(parcours)/clients/[id]/societe/edit-actions'
import type { CompanyOwnership, CompanyPeople } from '../lib/company-core'
import type { OwnershipLine } from '../lib/company-edit'
import { CompanyLinkPanel, type LinkPanelOpen } from './company-link-panel'
import { CompanyPersonPanel, type PersonPanelOpen } from './company-person-panel'
import { CompanyPieceDrop } from './company-piece'
import { CompanyPieces } from './company-pieces'
import { CompanyRulePanel } from './company-rule-panel'
import { CompanyShell } from './company-shell'

type Frame = {
  steps: JourneyStep[]
  railTitle: string
  title: string
  savedAt: string | null
  backHref: string
  nextHref?: string
  update: { href: string; label: string; heading: ReactNode } | null
}

type Place = { clientId: string; companyId: string; fileId: string; editable: boolean }

/** The banner of the step: the register compared (states 2, 3), a file sent or in review (10 b). */
export type StepBanner = {
  tone: 'success' | 'warning' | 'info'
  title?: string
  text: string
}

/** The foot of a step: « Continuer », or « Retour à la fiche client » alone on a closed file. */
function foot(frame: Frame, place: Place, locale: Locale, held: string | null) {
  if (!place.editable && !frame.update) {
    return {
      back: {
        label: t('partner.company.edit.back_to_client', locale),
        href: `/clients/${place.clientId}`,
      },
      next: undefined,
    }
  }
  return {
    back: { label: t('partner.company.back', locale), href: frame.backHref },
    next: {
      label: t('partner.company.continue', locale),
      href: frame.update?.href ?? frame.nextHref,
      disabled: held !== null,
      describedBy: held ? 'company-step-held' : undefined,
    },
  }
}

/** The articles at step 2 (D2 v215 state 9): to drop, or dropped and read. */
export type ArticlesView = {
  itemId: string
  status: string
  /** The articles filed, their name; the links their reading proposed, still to verify. */
  name: string | null
  proposed: string[]
}

/**
 * PAR-22 step 2 « Détention et contrôle » (D2 v198 `PAR-22-societe-etats` 1; D2 v215
 * `PAR-22-societe-saisie` 1 to 4 and 9): the graph as `core` holds it, the adviser's tools to
 * add or change a link, the lines in gap with the register, the company's pieces (the articles
 * first, read to propose the associates), and who signs the declaration.
 */
export function CompanyOwnershipStep({
  frame,
  place,
  label,
  ownership,
  graph,
  lines,
  banner = null,
  closed = null,
  articles = null,
  items,
  declaration,
  representative,
  extractOn,
  locale,
}: {
  frame: Frame
  place: Place
  /** « Graphe de détention de Rouvière Participations SAS ». */
  label: string
  ownership: CompanyOwnership
  graph: { nodes: GraphNode[]; edges: GraphEdge[] }
  lines: OwnershipLine[]
  /** The register compared: the same, a gap, no inscription, no answer. */
  banner?: StepBanner | null
  /** The file sent or with 1vest: read only, said why (10 b). */
  closed?: StepBanner | null
  articles?: ArticlesView | null
  items: { id: string; kind: string; status: string }[]
  declaration: string
  representative: string
  extractOn: string | null
  locale: Locale
}) {
  const [panel, setPanel] = useState<LinkPanelOpen | null>(null)
  const edit = place.editable
  // Nothing declared: only the company in the graph (state 4); « Continuer » says why it waits.
  const held = ownership.links.some((l) => l.type !== 'legal_representative')
    ? null
    : t('partner.company.edit.empty.held', locale)
  const { back, next } = foot(frame, place, locale, edit ? held : null)
  const tools = (
    <>
      <b>{t('partner.company.own.tools', locale)}</b>
      {edit && (
        <Button variant="secondary" size="sm" icon="add" onClick={() => setPanel({ kind: 'add' })}>
          {t('inv.ed.panel.add', locale)}
        </Button>
      )}
    </>
  )
  return (
    <CompanyShell
      steps={frame.steps}
      railTitle={frame.railTitle}
      title={frame.title}
      savedAt={frame.savedAt}
      fields={null}
      back={back}
      next={next}
      update={frame.update}
      locale={locale}
    >
      <div className="iv-vstack par-company__main">
        {closed && (
          <StatusBanner tone={closed.tone} wide locale={locale}>
            {closed.text}
          </StatusBanner>
        )}
        {banner && banner.tone !== 'success' && (
          <StatusBanner tone={banner.tone} wide locale={locale}>
            {banner.text}
          </StatusBanner>
        )}
        <p className="iv-t-body iv-muted">{t('partner.company.own.lead', locale)}</p>
        <OwnershipGraph
          label={label}
          nodes={graph.nodes}
          edges={graph.edges}
          subject={ownership.subject}
          tools={tools}
          legend={t('inv.ed.legend.direction', locale)}
          validatedLegend={t('partner.company.own.validated', locale)}
          proposedLegend={t('partner.company.edit.legend.yours', locale)}
          uboLegend={t('partner.company.edit.legend.ubo', locale)}
          locale={locale}
        />
        {held && <p className="iv-t-body">{t('partner.company.edit.empty', locale)}</p>}
        {lines.length > 0 && (
          <ul className="iv-flat iv-vstack par-company__lines">
            {lines.map((l) => (
              <li key={l.linkId} className="iv-box par-company__line">
                <div className="iv-vstack">
                  <span className="iv-t-body">{l.text}</span>
                  {l.meta && <span className="iv-t-footnote iv-muted">{l.meta}</span>}
                </div>
                {l.gap && <Badge tone="warning">{t('partner.company.edit.gap', locale)}</Badge>}
                {edit && l.action && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setPanel({ kind: l.action as 'edit' | 'verify', linkId: l.linkId })
                    }
                  >
                    {t(l.action === 'edit' ? 'ui.edit' : 'partner.company.edit.verify', locale)}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {banner?.tone === 'success' && (
          <StatusBanner
            tone="success"
            icon="check-circle"
            title={banner.title}
            wide
            locale={locale}
          >
            {` ${banner.text}`}
          </StatusBanner>
        )}
        {(articles || items.length > 0) && (
          <div className="iv-vstack par-company__piece">
            <p className="iv-field__label">{t('partner.company.own.pieces', locale)}</p>
            {articles && (
              <ArticlesPiece
                articles={articles}
                place={place}
                onVerify={(linkId) => setPanel({ kind: 'verify', linkId })}
                locale={locale}
              />
            )}
            {items.length > 0 && (
              <CompanyPieces {...place} step="ownership" items={items} locale={locale} />
            )}
          </div>
        )}
        <KeyValue
          items={[{ label: t('partner.company.own.declaration', locale), value: declaration }]}
        />
        {held && edit && (
          <p className="iv-t-footnote iv-muted" id="company-step-held">
            {held}
          </p>
        )}
      </div>
      {panel && (
        <CompanyLinkPanel
          key={panel.kind === 'add' ? 'add' : `${panel.kind}-${panel.linkId}`}
          open={panel}
          onClose={() => setPanel(null)}
          clientId={place.clientId}
          companyId={place.companyId}
          fileId={place.fileId}
          ownership={ownership}
          representative={representative}
          extractOn={extractOn}
          locale={locale}
        />
      )}
    </CompanyShell>
  )
}

/** The statuses on which a piece is still to give. */
const OPEN = ['requested', 'expired', 'rejected']

/**
 * « Statuts à jour » at step 2 (D2 v215 state 9): the zone while they are to drop; dropped, read
 * automatically, the associates they give proposed in the graph, « À vérifier » and « Vérifier »
 * while one is left.
 */
function ArticlesPiece({
  articles,
  place,
  onVerify,
  locale,
}: {
  articles: ArticlesView
  place: Place
  onVerify: (linkId: string) => void
  locale: Locale
}) {
  if (OPEN.includes(articles.status) && place.editable) {
    return (
      <CompanyPieceDrop
        {...place}
        itemId={articles.itemId}
        step="ownership"
        title={t('partner.company.edit.articles.drop', locale)}
        hint={t('partner.company.edit.articles.hint', locale)}
        reading={t('partner.company.edit.articles.reading', locale)}
        locale={locale}
      />
    )
  }
  const first = articles.proposed[0]
  return (
    <div className="iv-box par-company__pieceline">
      <span className="iv-vstack">
        <span className="iv-t-body">{t('inv.ef.kind.articles_of_association', locale)}</span>
        <span className="iv-t-footnote iv-muted">
          {articles.name ? `${articles.name} · ` : ''}
          {articles.proposed.length === 1
            ? t('partner.company.edit.articles.read.one', locale)
            : articles.proposed.length > 0
              ? t('partner.company.edit.articles.read', locale).replace(
                  '{{count}}',
                  String(articles.proposed.length),
                )
              : t('partner.company.edit.articles.read.none', locale)}
        </span>
      </span>
      {first && place.editable ? (
        <span className="iv-hstack">
          <Badge tone="warning">{t('partner.company.edit.to_verify', locale)}</Badge>
          <Button variant="secondary" size="sm" onClick={() => onVerify(first)}>
            {t('partner.company.edit.verify', locale)}
          </Button>
        </span>
      ) : (
        <Badge tone="info">{t('partner.company.piece.status.received', locale)}</Badge>
      )}
    </div>
  )
}

export type PersonView = {
  id: string
  name: string
  fn: string
  roles: PersonRoleItem[]
  facts: { label: string; value: ReactNode }[]
  /** « Modifier »: the function of anyone; the roles of a person the adviser added. */
  edit: boolean
  /** « Retirer »: a card the adviser added. */
  remove: boolean
}

/** The rule as step 3 shows it, and what « Règle de signature » opens on. */
export type RuleView = {
  label: string
  detail: string | null
  /** « Lu sur les statuts, article 12 », « Lu sur la délégation du … », « Saisi par vous ». */
  from: string | null
  edit: boolean
}

/**
 * PAR-22 step 3 « Personnes » (D2 v198 `PAR-22-societe-etats` 2; D2 v215 states 5 to 8 and 13):
 * one card per person, « Modifier » and « Retirer » on what the adviser may change, « Ajouter une
 * personne », the company's signature rule and its proof, an American person said before the file
 * goes.
 */
export function CompanyPeopleStep({
  frame,
  place,
  people,
  persons,
  clientPersonId,
  clientFacts,
  rule,
  articles,
  items,
  us = null,
  closed = null,
  representative,
  locale,
}: {
  frame: Frame
  place: Place
  people: CompanyPeople
  persons: PersonView[]
  clientPersonId: string | null
  /** The client's piece and answer, from his own file (state 5): read only here. */
  clientFacts: { id: string; pep: string; update: string }
  rule: RuleView
  /** The articles filed, for « Une clause des statuts ». */
  articles: { id: string; title: string } | null
  items: { id: string; kind: string; status: string }[]
  /** State 13: an American person among the signatories or the beneficial owners. */
  us?: string | null
  closed?: StepBanner | null
  representative: string
  locale: Locale
}) {
  const router = useRouter()
  const [panel, setPanel] = useState<PersonPanelOpen | null>(null)
  const [rulePanel, setRulePanel] = useState(false)
  const [removing, start] = useTransition()
  const edit = place.editable
  const { back, next } = foot(frame, place, locale, null)
  const remove = (personId: string) =>
    start(async () => {
      await removeCompanyPerson(place.clientId, place.companyId, personId)
      router.refresh()
    })
  return (
    <CompanyShell
      steps={frame.steps}
      railTitle={frame.railTitle}
      title={frame.title}
      savedAt={frame.savedAt}
      fields={null}
      back={back}
      next={next}
      update={frame.update}
      locale={locale}
    >
      <div className="iv-vstack par-company__main">
        {closed && (
          <StatusBanner tone={closed.tone} wide locale={locale}>
            {closed.text}
          </StatusBanner>
        )}
        {us && (
          <StatusBanner tone="info" wide locale={locale}>
            {us}
          </StatusBanner>
        )}
        <p className="iv-t-body iv-muted">{t('partner.company.people.lead', locale)}</p>
        {persons.length === 0 ? (
          <p className="iv-t-body">{t('partner.company.people.empty', locale)}</p>
        ) : (
          <People>
            {persons.map((p) => (
              <PersonCard
                key={p.id}
                name={p.name}
                fn={p.fn}
                roles={p.roles}
                facts={p.facts}
                onEdit={
                  edit && p.edit ? () => setPanel({ kind: 'edit', personId: p.id }) : undefined
                }
                onRemove={edit && p.remove && !removing ? () => remove(p.id) : undefined}
                removeLabel={t('partner.company.edit.person.remove', locale)}
                locale={locale}
              />
            ))}
          </People>
        )}
        {edit && people.canAdd !== false && (
          <div>
            <Button variant="secondary" icon="add" onClick={() => setPanel({ kind: 'add' })}>
              {t('partner.company.edit.person.add', locale)}
            </Button>
          </div>
        )}
        <KeyValue
          items={[
            {
              label: t('partner.company.people.rule', locale),
              value: (
                <span className="iv-vstack">
                  <span>{rule.label}</span>
                  {rule.detail && <span className="iv-muted">{rule.detail}</span>}
                  {rule.from && <Mark icon="document" text={rule.from} />}
                  {edit && rule.edit && (
                    <span>
                      <Button variant="secondary" size="sm" onClick={() => setRulePanel(true)}>
                        {t('ui.edit', locale)}
                      </Button>
                    </span>
                  )}
                </span>
              ),
            },
          ]}
        />
        {items.length > 0 && (
          <CompanyPieces {...place} step="people" items={items} locale={locale} />
        )}
      </div>
      {panel && (
        <CompanyPersonPanel
          key={panel.kind === 'add' ? 'add' : panel.personId}
          open={panel}
          onClose={() => setPanel(null)}
          clientId={place.clientId}
          companyId={place.companyId}
          fileId={place.fileId}
          people={people}
          clientPersonId={clientPersonId}
          clientFacts={clientFacts}
          representative={representative}
          locale={locale}
        />
      )}
      {rulePanel && (
        <CompanyRulePanel
          onClose={() => setRulePanel(false)}
          clientId={place.clientId}
          companyId={place.companyId}
          fileId={place.fileId}
          people={people}
          articles={articles}
          locale={locale}
        />
      )}
    </CompanyShell>
  )
}
