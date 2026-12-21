import { COUNTRIES } from '@1vest/places'
import { Icon, StatusBanner, TextArea } from '@1vest/ui'
import type { ReactNode } from 'react'
import {
  drawn,
  genderOf,
  linkWords,
  NATURES,
  type Nature,
  type Ownership,
  otherMeansPeople,
  pathWords,
  percent,
  roomOf,
  statusRowOf,
} from '../../../../../lib/ownership'
import type { Words } from '../../../../../lib/say'
import { one, type Query } from '../../../_parts/frame'
import { UrlPanel } from '../../../_parts/overlay'
import { ownershipAction } from './actions'
import { statusShort } from './entity-status'
import { StatusSourceFields } from './entity-status-fields'
import { DeclarationShown } from './ownership'
import { AddLinkFields, NatureFields, OtherMeansFields } from './ownership-add'

/** The panels' words, for the parts that choose on the client (rule 1: keys, said here). */
function texts(w: Words): Record<string, string> {
  const { say } = w
  const t: Record<string, string> = {
    who: say('bo.own.panel.who'),
    whoGraph: say('bo.own.panel.who.graph'),
    whoPerson: say('bo.own.panel.who.person'),
    whoEntity: say('bo.own.panel.who.entity'),
    kindPerson: say('bo.own.kind.person'),
    kindEntity: say('bo.own.kind.entity'),
    firstNames: say('bo.own.panel.firstNames'),
    lastName: say('bo.own.panel.lastName'),
    legalName: say('bo.own.panel.legalName'),
    legalForm: say('bo.own.panel.legalForm'),
    country: say('bo.own.panel.country'),
    holds: say('bo.own.panel.holds'),
    subscriber: say('bo.own.panel.subscriber'),
    nature: say('bo.own.panel.nature'),
    repHint: say('bo.own.panel.rep.hint'),
    percent: say('bo.own.panel.percent'),
    percentHint: say('bo.own.panel.percent.hint'),
    piece: say('bo.own.panel.piece'),
    noPiece: say('bo.own.panel.nopiece'),
    'problem.exists': say('bo.error.invalid.link.exists'),
    'problem.cycle': say('bo.error.invalid.to.cycle'),
    'problem.over_total': say('bo.error.invalid.percentBp.over_total'),
  }
  for (const n of NATURES) t[`nature.${n}`] = say(`bo.own.nature.${n}`)
  return t
}

/** The hidden fields every panel's form carries: the file, the gesture, where a refusal returns. */
function Hidden({ fileId, action, back }: { fileId: string; action: string; back: string }) {
  return (
    <>
      <input type="hidden" name="file" value={fileId} />
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="back" value={back} />
    </>
  )
}

/** « Motif », required, kept in the file's history (D3 v210 states 4, 6, 7 and 10). */
function Reason({ w }: { w: Words }) {
  return (
    <TextArea
      name="reason"
      label={w.say('bo.own.panel.reason')}
      help={w.say('bo.own.panel.reason.hint')}
      required
      maxLength={1000}
      locale={w.locale}
    />
  )
}

/** A link shown in a panel, as it stands: « Proposition » or « Lien ». */
function Shown({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="bo-stack">
      <h3 className="iv-t-label" style={{ margin: 0 }}>
        {label}
      </h3>
      <div className="iv-box">{children}</div>
    </section>
  )
}

/** A refusal's reason, as `core` takes it (D3 v224: « 2 000 caractères au plus »). */
const REFUSAL_MAX = 2000

/** The graph's natures a correction may take: a representative's power is block 4's. */
const GRAPH_NATURES: readonly Nature[] = NATURES.filter((n) => n !== 'legal_representative')

/**
 * BO-42 blocks 1 and 2's panels (D3 v210 `BO-42-graphe-etats`, `BO-42-beneficiaires-etats`), the
 * kit's side panel without its scrim, opened by the page's address. None out of review: the
 * blocks are read only then (state 14).
 */
export function OwnershipPanels({
  ownership: o,
  query,
  fileId,
  documents,
  w,
}: {
  ownership: Ownership
  query: Awaited<Query>
  fileId: string
  documents: { id: string; title: string }[]
  w: Words
}) {
  if (!o.decidable) return null
  const { say, locale } = w
  const base = `/conformite/entites/${fileId}`
  const nodeName = (id: string) => o.nodes.find((n) => n.id === id)?.name ?? ''
  const t = texts(w)
  const panel = (props: {
    query: string
    title: string
    sub?: string
    form: string
    submit: string
    needs: string[]
    action: string
    children: ReactNode
  }) => (
    <UrlPanel
      close={base}
      title={props.title}
      sub={props.sub}
      form={props.form}
      submit={props.submit}
      needs={props.needs}
      clear
      locale={locale}
    >
      <form id={props.form} action={ownershipAction} className="bo-stack bo-stack--lg">
        <Hidden fileId={fileId} action={props.action} back={`${base}?${props.query}`} />
        {props.children}
      </form>
    </UrlPanel>
  )
  const linkOf = (id: string | undefined) => (id ? o.links.find((l) => l.id === id) : undefined)
  if (one(query.lien) === 'ajouter') {
    const names = locale === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
    const countries = COUNTRIES.map((c) => ({ value: c.iso2, label: names?.of(c.iso2) ?? c.name }))
    const inGraph = new Set(drawn(o).flatMap((l) => [l.from, l.to]))
    const nodes = o.nodes
      .filter((n) => n.id !== o.subject && inGraph.has(n.id))
      .map((n) => ({ id: n.id, name: n.name, kind: n.kind }))
    const holdable = [
      { id: o.subject, name: nodeName(o.subject) },
      ...o.nodes
        .filter((n) => n.kind === 'organisation' && n.id !== o.subject && inGraph.has(n.id))
        .map((n) => ({ id: n.id, name: n.name })),
    ]
    return panel({
      query: 'lien=ajouter',
      title: say('bo.own.add'),
      sub: say('bo.own.panel.add.sub'),
      form: 'bo42-add',
      submit: say('bo.own.panel.add.submit'),
      needs: ['ready'],
      action: 'add_link',
      children: (
        <AddLinkFields
          form="bo42-add"
          subject={o.subject}
          nodes={nodes}
          holdable={holdable}
          documents={documents}
          countries={countries}
          links={o.links.map((l) => ({
            from: l.from,
            to: l.to,
            type: l.type,
            fromEntity: o.nodes.find((n) => n.id === l.from)?.kind === 'organisation',
          }))}
          room={Object.fromEntries(holdable.map((h) => [h.id, roomOf(o, h.id, null)]))}
          t={t}
          locale={locale}
        />
      ),
    })
  }
  // The percentage as the field shows it: « 68,5 », « 68.5 » in English; `core` reads both.
  const percentText = (bp: number | null) =>
    bp === null
      ? ''
      : new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
          maximumFractionDigits: 2,
          useGrouping: false,
        }).format(bp / 100)
  const correcting = linkOf(one(query.corriger))
  if (correcting?.status === 'proposed') {
    return panel({
      query: `corriger=${correcting.id}`,
      title: say('bo.own.panel.correct.title'),
      sub: say('bo.own.panel.correct.sub'),
      form: 'bo42-correct',
      submit: say('bo.own.panel.correct.submit'),
      needs: ['ready'],
      action: 'correct_link',
      children: (
        <>
          <input type="hidden" name="linkId" value={correcting.id} />
          <Shown label={say('bo.own.panel.proposed')}>
            <b>{nodeName(correcting.from)}</b>
            <span className="bo-sub">{linkWords(o, correcting, say, locale)}</span>
          </Shown>
          <NatureFields
            form="bo42-correct"
            current={null}
            natures={GRAPH_NATURES}
            room={roomOf(o, correcting.to, correcting.id)}
            t={t}
            locale={locale}
          />
        </>
      ),
    })
  }
  const editing = linkOf(one(query.modifier))
  if (editing?.status === 'validated') {
    return panel({
      query: `modifier=${editing.id}`,
      title: say('bo.own.panel.edit.title'),
      sub: `${nodeName(editing.from)}${say('bo.own.links.sep')}${linkWords(o, editing, say, locale)}`,
      form: 'bo42-edit',
      submit: say('bo.own.panel.edit.submit'),
      needs: ['ready'],
      action: 'correct_link',
      children: (
        <>
          <input type="hidden" name="linkId" value={editing.id} />
          <NatureFields
            form="bo42-edit"
            current={{ type: editing.type as Nature, percent: percentText(editing.percentBp) }}
            natures={editing.type === 'legal_representative' ? NATURES : GRAPH_NATURES}
            room={roomOf(o, editing.to, editing.id)}
            t={t}
            locale={locale}
          />
        </>
      ),
    })
  }
  const setting = linkOf(one(query.ecarter))
  if (setting?.status === 'proposed') {
    return panel({
      query: `ecarter=${setting.id}`,
      title: say('bo.own.panel.setAside.title'),
      form: 'bo42-setaside',
      submit: say('bo.own.setAside'),
      needs: ['reason'],
      action: 'set_aside_link',
      children: (
        <>
          <input type="hidden" name="linkId" value={setting.id} />
          <Shown label={say('bo.own.panel.proposed')}>
            <b>{nodeName(setting.from)}</b>
            <span className="bo-sub">{linkWords(o, setting, say, locale)}</span>
          </Shown>
          <Reason w={w} />
        </>
      ),
    })
  }
  // « Refuser » a link the team declared (D3 v224 state 3): the declaration recalled, a reason
  // the team reads on the link.
  const refusing = linkOf(one(query['refuser-lien']))
  if (refusing?.status === 'declared') {
    const declarer = refusing.declared?.by?.name
    return panel({
      query: `refuser-lien=${refusing.id}`,
      title: say('bo.own.panel.refuse.title'),
      sub: nodeName(refusing.from),
      form: 'bo42-refuse',
      submit: say('bo.own.refuse'),
      needs: ['reason'],
      action: 'refuse_link',
      children: (
        <>
          <input type="hidden" name="linkId" value={refusing.id} />
          <section className="bo-stack">
            <h3 className="iv-t-label" style={{ margin: 0 }}>
              {say('bo.own.panel.declaration')}
            </h3>
            <DeclarationShown o={o} l={refusing} w={w} />
          </section>
          <TextArea
            name="reason"
            label={say('bo.own.panel.reason')}
            help={
              declarer
                ? say('bo.own.panel.refuse.hint', { who: declarer })
                : say('bo.own.panel.refuse.hint.team')
            }
            required
            maxLength={REFUSAL_MAX}
            locale={locale}
          />
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.own.panel.refuse.note')}</span>
          </p>
        </>
      ),
    })
  }
  const removing = linkOf(one(query.retirer))
  if (removing?.status === 'validated') {
    return panel({
      query: `retirer=${removing.id}`,
      title: say('bo.own.panel.remove.title'),
      form: 'bo42-remove',
      submit: say('bo.own.remove'),
      needs: ['reason'],
      action: 'remove_link',
      children: (
        <>
          <input type="hidden" name="linkId" value={removing.id} />
          <Shown label={say('bo.own.panel.link')}>
            <b>{nodeName(removing.from)}</b>
            <span className="bo-sub">{linkWords(o, removing, say, locale)}</span>
          </Shown>
          {/* Before the gesture, the decision it re-opens (v210 state 6); none, no banner. */}
          {removing.reopens.map((r) => {
            const g = genderOf(o.nodes.find((n) => n.id === r.personId))
            const words = {
              name: r.name ?? '',
              decision: say(`bo.own.decision.${r.decision}.${g}`),
              was: r.shareBp === null ? '' : percent(r.shareBp, locale),
              next: r.nextShareBp === null ? '' : percent(r.nextShareBp, locale),
            }
            return (
              <StatusBanner key={r.personId} tone="warning" wide locale={locale}>
                {r.nextShareBp === null
                  ? say(`bo.own.remove.warn.none.${g}`, words)
                  : say(`bo.own.remove.warn.${g}`, words)}
              </StatusBanner>
            )
          })}
          <Reason w={w} />
        </>
      ),
    })
  }
  const candidate = o.beneficialOwners.find(
    (b) => b.personId === one(query['ecarter-candidat']) && b.decision === 'candidate',
  )
  if (candidate) {
    const g = genderOf(o.nodes.find((n) => n.id === candidate.personId))
    return panel({
      query: `ecarter-candidat=${candidate.personId}`,
      title: say(`bo.own.panel.ownerSetAside.title.${g}`),
      form: 'bo42-owner',
      submit: say('bo.own.setAside'),
      needs: ['reason'],
      action: 'set_aside_beneficial_owner',
      children: (
        <>
          <input type="hidden" name="personId" value={candidate.personId} />
          <Shown label={say('bo.own.col.person')}>
            <b>{candidate.name}</b>
            <span className="bo-sub">
              {candidate.paths.map((p) => pathWords(o, p, say, locale)).join(' ')}
            </span>
            {candidate.sharePercentBp !== null && (
              <span className="bo-sub">{percent(candidate.sharePercentBp, locale)}</span>
            )}
          </Shown>
          <Reason w={w} />
        </>
      ),
    })
  }
  // « Confirmer le statut » and « Ne pas retenir » (D3 v232 4 bis, 4 ter): the statuses the team
  // declared on an entity it added, still undecided.
  const statusRow = (key: string) => {
    const row = statusRowOf(o, one(query[key]) ?? '')
    const undecided = row?.statuses.filter((s) => s.decision === null).map((s) => s.status)
    return row && undecided && undecided.length > 0 ? { row, undecided } : null
  }
  const confirming = statusRow('confirmer-statut')
  if (confirming) {
    const id = confirming.row.organisationId
    return panel({
      query: `confirmer-statut=${id}`,
      title: say('bo.st.panel.confirm.title'),
      sub: say('bo.st.panel.sub', {
        name: nodeName(id),
        status: statusShort(confirming.undecided, w),
      }),
      form: 'bo42-status',
      submit: say('bo.st.panel.confirm.submit'),
      needs: ['ready'],
      action: 'confirm_entity_status',
      children: (
        <>
          <input type="hidden" name="organisationId" value={id} />
          <StatusSourceFields
            form="bo42-status"
            documents={documents}
            t={{
              on: say('bo.st.panel.on'),
              onDocument: say('bo.st.panel.on.document'),
              onPublic: say('bo.st.panel.on.public'),
              piece: say('bo.st.panel.piece'),
              source: say('bo.st.panel.source'),
              sourceHint: say('bo.st.panel.source.hint'),
              consulted: say('bo.st.panel.consulted'),
            }}
            locale={locale}
          />
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.st.panel.confirm.note', { name: nodeName(id) })}</span>
          </p>
        </>
      ),
    })
  }
  const refusingStatus = statusRow('ne-pas-retenir')
  if (refusingStatus) {
    const id = refusingStatus.row.organisationId
    const declarer = refusingStatus.row.declared?.by?.name
    return panel({
      query: `ne-pas-retenir=${id}`,
      title: say('bo.st.panel.notRetain.title'),
      sub: say('bo.st.panel.sub', {
        name: nodeName(id),
        status: statusShort(refusingStatus.undecided, w),
      }),
      form: 'bo42-status-no',
      submit: say('bo.st.notRetain'),
      needs: ['reason'],
      action: 'not_retain_entity_status',
      children: (
        <>
          <input type="hidden" name="organisationId" value={id} />
          <TextArea
            name="reason"
            label={say('bo.st.panel.reason')}
            help={
              declarer
                ? say('bo.st.panel.reason.hint', { who: declarer })
                : say('bo.st.panel.reason.hint.team')
            }
            required
            maxLength={REFUSAL_MAX}
            locale={locale}
          />
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.st.panel.notRetain.note', { name: nodeName(id) })}</span>
          </p>
        </>
      ),
    })
  }
  if (one(query['autres-moyens']) === '1') {
    const people = otherMeansPeople(o)
    return panel({
      query: 'autres-moyens=1',
      title: say('bo.own.otherMeans.add'),
      sub: say('bo.own.panel.otherMeans.sub'),
      form: 'bo42-other',
      submit: say('bo.own.panel.otherMeans.submit'),
      needs: ['ready', 'reason'],
      action: 'add_other_means_control',
      children: (
        <>
          <OtherMeansFields form="bo42-other" people={people} t={t} locale={locale} />
          <Reason w={w} />
        </>
      ),
    })
  }
  return null
}
