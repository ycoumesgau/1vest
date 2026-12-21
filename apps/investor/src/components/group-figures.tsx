import { t } from '@1vest/i18n'
import { ButtonLink, DemoTag, formatNumber, Link, StatusBanner } from '@1vest/ui'
import type { ReactNode } from 'react'
import { GroupExportFailed } from '@/components/group-export-failed'
import type { GroupEntity, GroupFigures, GroupView, PendingCommitment } from '@/lib/group'
import type { Texts } from '@/lib/text'

/**
 * « Chiffres du groupe » (D1 v236 `Groupe`, `Engagements`; D0 v46's complete view, in the kit's
 * own classes): by entity (`Groupe`), or by entity and fund (`Engagements`), the group's total in
 * the foot, « Exporter », and under it the notes D1 prints. An entity with no confirmed
 * commitment says what it has to sign instead of figures. Nothing is computed: `core` gives every
 * figure (ADR `2026-12-02-group-reads.md`).
 */
export function GroupFigureTable({
  view,
  funds,
  exportHref,
  entityHref,
  lineHref,
  filter = {},
  failed = false,
  level = 3,
  single = false,
  x,
}: {
  view: GroupView
  /** The page's filters (`Engagements`): an entity or a fund it leaves out is not a row. */
  filter?: { holder?: string; fund?: string }
  /** The export just failed (`export=failed`): D1 v221 `OperationsExportEchec`'s banner. */
  failed?: boolean
  /** A section of the page (`h2`, `Groupe` and `Engagements`), or of one (`h3`). */
  level?: 2 | 3
  /** `Engagements`: each entity followed by its funds. */
  funds?: boolean
  /**
   * The session reads one entity only (D1 v261 `EngagementsUneEntite`, v262): « Chiffres de … »,
   * its funds' rows without the entity's, a total from two funds.
   */
  single?: boolean
  exportHref: string
  /** Where an entity's name leads (`Groupe`: its detail in Engagements). */
  entityHref?: (holderId: string) => string
  /** Where a fund's line leads (`Engagements`: INV-21 for that entity and fund, D1 v257). */
  lineHref?: (holderId: string, fundId: string) => string
  x: Texts
}) {
  const at = view.figuresAt
  // Before any value, the figures are the sums of the day (D1 v257 `GroupeSansValeur`); with a
  // fund without one, the sums of the day and the others' values at their date.
  const split = at !== null && view.total.unvalued.length > 0
  const date = x.day(at ? at.to : view.today)
  const ratio = (value: number | null) => (value === null ? '—' : `${formatNumber(value, x.l, 2)}x`)
  // A ratio that waits for a value: « — », read « pas encore calculé ».
  const waits = (
    <>
      <span aria-hidden="true">{ratio(null)}</span>
      <span className="iv-sr">{x.say('inv.group.figures.uncomputed')}</span>
    </>
  )
  const cells = (f: GroupFigures) => {
    const valueless = f.value === null || f.unvalued.length > 0
    return (
      <>
        {[f.committed, f.called, f.uncalled, f.distributed].map((v, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the columns are fixed, in this order
          <td key={i} className="is-num">
            {x.euros(v)}
          </td>
        ))}
        <td className={f.value === null ? 'is-num iv-muted' : 'is-num'}>
          {f.value === null
            ? x.say('inv.group.figures.unvalued')
            : f.unvalued.length > 0
              ? // The amount shown, the funds it leaves out read (D1 v257 `GroupeSansValeur`).
                [
                  x.euros(f.value),
                  <span key="sr" className="iv-sr">
                    {x.say('inv.group.figures.without.sr', {
                      funds: f.unvalued.map((u) => u.name).join(', '),
                    })}
                  </span>,
                ]
              : x.euros(f.value)}
        </td>
        <td className="is-num">{ratio(f.dpi)}</td>
        {[f.rvpi, f.tvpi].map((v, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the columns are fixed, in this order
          <td key={`r${i}`} className={valueless ? 'is-num iv-muted' : 'is-num'}>
            {valueless ? waits : ratio(v)}
          </td>
        ))}
        <td className={valueless ? 'is-num iv-muted' : 'is-num'}>
          {valueless ? (
            waits
          ) : f.yearlyReturnBp === null ? (
            <span className="iv-perf__sub">{t('ui.perf.recent.short', x.l)}</span>
          ) : (
            x.rate(f.yearlyReturnBp, 1)
          )}
        </td>
      </>
    )
  }
  const byEntity = new Map(view.byEntity.map((e) => [e.holderId, e]))
  const rows: ReactNode[] = []
  // One entity's funds by themselves (D1 v261), before its first confirmed line too: then only
  // its commitments to come, one row each (D1 v262 `EngagementsUneEntiteAvant`).
  const byFund = single && funds
  // No figure yet, in the view the filters leave: no total, no « Exporter » (D1 v262).
  const figured = view.byEntity.length > 0
  // The funds in the order of the page's « Fonds » filter: those with figures, then those with
  // only a commitment to come.
  const fundRank = new Map<string, number>()
  for (const id of [
    ...view.lines.map((l) => l.fund.id),
    ...view.entities.flatMap((e) => e.pending.map((p) => p.fund.id)),
  ]) {
    if (!fundRank.has(id)) fundRank.set(id, fundRank.size)
  }
  for (const entity of tableOrder(view)) {
    if (filter.holder && entity.holderId !== filter.holder) continue
    const figures = byEntity.get(entity.holderId)
    const name = entityHref ? (
      <Link href={entityHref(entity.holderId)} locale={x.l}>
        {entity.name}
      </Link>
    ) : (
      entity.name
    )
    if (!figures && !byFund) {
      const pending = pendingOf(entity, filter.fund)
      // Nothing in the fund filtered on: not a row. Unfiltered, an entity with no commitment yet
      // still has its row, « Aucun engagement. » (D1 v257 `GroupeSansValeur`).
      if (!pending && filter.fund) continue
      rows.push(
        <tr key={entity.holderId} className="is-entity">
          <th scope="row">{entity.name}</th>
          <td colSpan={9} className="iv-muted">
            <Unconfirmed pending={pending} x={x} />
          </td>
        </tr>,
      )
      continue
    }
    if (figures && !byFund) {
      rows.push(
        <tr key={entity.holderId} className="is-entity">
          <th scope="row">{name}</th>
          {cells(figures)}
        </tr>,
      )
    }
    if (funds) {
      const own = view.lines.filter((l) => l.holderId === entity.holderId)
      const waiting = entity.pending.filter((p) => !filter.fund || p.fund.id === filter.fund)
      // Fund by fund in the filter's order, a commitment to come under its fund's line (D1 v262:
      // « Les lignes suivent l'ordre des fonds du filtre »).
      const order = [...new Set([...own, ...waiting].map((r) => r.fund.id))].sort(
        (a, b) => (fundRank.get(a) ?? 0) - (fundRank.get(b) ?? 0),
      )
      for (const fundId of order) {
        for (const line of own.filter((l) => l.fund.id === fundId)) {
          rows.push(
            <tr key={`${entity.holderId}:${line.fund.id}`}>
              <th scope="row">
                {lineHref ? (
                  <Link href={lineHref(entity.holderId, line.fund.id)} locale={x.l}>
                    {line.fund.name}
                  </Link>
                ) : (
                  line.fund.name
                )}
              </th>
              {cells(line)}
            </tr>,
          )
        }
        // A commitment not yet confirmed: its fund's row says what is left and that it counts
        // once accepted (D1 v258, the forms of v260).
        for (const pending of waiting.filter((p) => p.fund.id === fundId)) {
          rows.push(
            <tr key={pending.subscriptionId}>
              <th scope="row">{pending.fund.name}</th>
              <td colSpan={9} className="iv-muted">
                {pendingLine(pending, x)}
              </td>
            </tr>,
          )
        }
      }
    }
  }
  const heads = [
    'ui.perf.committed',
    'ui.perf.called',
    'ui.perf.uncalled',
    'ui.perf.distributed',
    'ui.perf.residual',
    'ui.perf.dpi',
    'ui.perf.rvpi',
    'ui.perf.tvpi',
    'ui.perf.irr',
  ] as const
  const captionId = funds ? 'group-figures-funds' : 'group-figures'
  const Title = level === 2 ? 'h2' : 'h3'
  const only = byFund ? view.entities[0] : undefined
  // Filtered on a fund, one entity's figures are that fund's: « Chiffres d’… » (D1 v262).
  const oneFund = byFund && filter.fund ? fundNameOf(view, filter.fund) : undefined
  const caption = oneFund
    ? x.say(
        ELIDES.test(oneFund)
          ? 'inv.group.figures.caption.one.vowel'
          : 'inv.group.figures.caption.one',
        {
          fund: oneFund,
          date,
        },
      )
    : byFund
      ? split
        ? x.say('inv.group.figures.caption.fund.split', { sums: x.day(view.today), date })
        : x.say('inv.group.figures.caption.fund', { date })
      : split
        ? x.say(
            funds ? 'inv.group.figures.caption.funds.split' : 'inv.group.figures.caption.split',
            { sums: x.day(view.today), date },
          )
        : x.say(funds ? 'inv.group.figures.caption.funds' : 'inv.group.figures.caption', { date })
  // One entity's total once it has two funds (D1 v262 `EngagementsUneEntiteSansValeur`); a group's
  // always.
  const total = only ? figured && new Set(view.lines.map((l) => l.fund.id)).size > 1 : true
  return (
    <section className="iv-perf" aria-labelledby={`${captionId}-h`}>
      <div className="iv-perf__head">
        <Title id={`${captionId}-h`}>
          {only
            ? x.say(
                ELIDES.test(only.name) ? 'inv.group.figures.of.vowel' : 'inv.group.figures.of',
                {
                  entity: only.name,
                },
              )
            : x.say('inv.group.figures')}
        </Title>
        {(figured || !only) && (
          <ButtonLink href={exportHref} variant="secondary" size="sm" icon="download">
            {t('ui.perf.export', x.l)}
            <span className="iv-sr">{t('ui.perf.export.sr', x.l)}</span>
          </ButtonLink>
        )}
      </div>
      {failed && <GroupExportBanner href={exportHref} x={x} />}
      {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls sideways is reached by the keyboard (D0 v46) */}
      <div className="iv-perf__table" tabIndex={0} role="region" aria-labelledby={captionId}>
        <table className="iv-datatable iv-datatable--tight">
          <caption id={captionId}>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">
                {byFund
                  ? x.say('inv.group.figures.fund')
                  : funds
                    ? t('ui.perf.col.name', x.l)
                    : x.say('inv.group.figures.entity')}
              </th>
              {heads.map((key) => (
                <th key={key} scope="col" className="is-num">
                  {t(key, x.l)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{rows}</tbody>
          {total && (
            <tfoot>
              <tr>
                <th scope="row">
                  {only ? x.say('inv.group.figures.total') : t('ui.perf.total', x.l)}
                </th>
                {cells(view.total)}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {only && !figured ? (
        // Nothing confirmed yet in what is shown: what makes the figures appear (D1 v262).
        <div className="iv-perf__notes">
          <p>{x.say(filter.fund ? 'inv.group.note.pending.fund' : 'inv.group.note.pending')}</p>
        </div>
      ) : (
        <GroupNotes view={view} single={byFund} x={x} />
      )}
    </section>
  )
}

/** The export just failed (`export=failed`): D1 v221 `OperationsExportEchec`'s banner. */
export function GroupExportBanner({ href, x }: { href: string; x: Texts }) {
  return (
    <GroupExportFailed>
      <StatusBanner
        tone="error"
        wide
        title={x.say('inv.ops.export.failed.xlsx')}
        actions={
          <ButtonLink href={href} variant="secondary" size="sm">
            {x.say('inv.ops.export.retry')}
          </ButtonLink>
        }
        locale={x.l}
      >
        {x.say('inv.group.export.failed')}
      </StatusBanner>
    </GroupExportFailed>
  )
}

const STATES = ['to_complete', 'to_sign', 'to_accept'] as const

/** The amounts not yet confirmed, by state; an amount not yet set is none (D1 v258). */
function sumsOf(pending: PendingCommitment[]) {
  const sums = { to_complete: 0, to_sign: 0, to_accept: 0 }
  for (const p of pending) sums[p.state] += p.amount ?? 0
  return sums
}

/**
 * « Engagements » on « Vue du groupe » (D1 `Groupe`, D1 v257 `GroupeEngagementEtats`, v258
 * `GroupeEngagementCas`): every commitment of the group, confirmed or not yet, and under it what
 * is not yet confirmed: one state, « dont 5 000 000,00 € à signer »; several, « dont 7 000 000,00 €
 * pas encore confirmés : 5 000 000,00 € à compléter avant signature, 2 000 000,00 € en attente
 * d'acceptation par 1vest »; with no amount set, none is written or counted, « plus 1
 * engagement à compléter avant signature, montant à confirmer ».
 */
export function commitmentsFact(entities: GroupEntity[], x: Texts, confirmed = 0) {
  const pending = entities.flatMap((e) => e.pending)
  const sums = sumsOf(pending)
  const states = STATES.filter((state) => sums[state] > 0)
  const open = states.reduce((n, state) => n + sums[state], 0)
  const total = entities.reduce((n, e) => n + e.committed, 0) + open
  const [only] = states
  const parts = [
    states.length > 1
      ? x.say('inv.group.commitments.pending', {
          amount: x.money(open),
          list: states
            .map((state) =>
              x.say(`inv.group.commitments.item.${state}`, { amount: x.money(sums[state]) }),
            )
            .join(', '),
        })
      : only
        ? x.say(`inv.group.commitments.${only}`, { amount: x.money(sums[only]) })
        : '',
    count(pending.filter((p) => p.amount === null).length, 'inv.group.commitments.unset', x),
  ].filter(Boolean)
  // Nothing waiting: how many are confirmed (D1 v257 `GroupeSansValeur`, « 1 engagement
  // confirmé », « tous confirmés »), `confirmed` being the number of commitments the figures hold.
  const none =
    pending.length === 0 && confirmed > 0
      ? x.say(
          confirmed === 1
            ? 'inv.group.commitments.confirmed.one'
            : 'inv.group.commitments.confirmed.all',
        )
      : undefined
  return {
    value: x.money(total),
    sub: parts.length > 0 ? parts.join(x.say('inv.group.entity.separator')) : none,
  }
}

/**
 * An entity card's « Engagements » line (D1 `Groupe`, v257, v258): « 3 000 000,00 €, confirmé ;
 * 2 000 000,00 €, signé, en attente d'acceptation par 1vest », each amount not yet confirmed
 * with its state; « Montant à confirmer, à compléter avant signature » with none set; « — » with
 * nothing.
 */
export function entityCommitments(entity: GroupEntity, x: Texts) {
  const sums = sumsOf(entity.pending)
  const parts = [
    ...(entity.committed > 0
      ? [x.say('inv.group.entity.confirmed', { amount: x.money(entity.committed) })]
      : []),
    ...STATES.filter((state) => sums[state] > 0).map((state) =>
      x.say(`inv.group.entity.${state}`, { amount: x.money(sums[state]) }),
    ),
    ...(entity.pending.some((p) => p.amount === null) ? [x.say('inv.group.entity.unset')] : []),
  ]
  return parts.length > 0 ? parts.join(x.say('inv.group.entity.separator')) : '—'
}

/** A fund's name, from its lines or a commitment to come in it. */
const fundNameOf = (view: GroupView, fund: string) =>
  view.lines.find((l) => l.fund.id === fund)?.fund.name ??
  view.entities.flatMap((e) => e.pending).find((p) => p.fund.id === fund)?.fund.name

/** An entity's commitment not yet confirmed, in the fund the page is filtered on if any. */
const pendingOf = (entity: GroupEntity, fund?: string) =>
  entity.pending.find((p) => !fund || p.fund.id === fund)

/**
 * What a commitment to complete still lacks, in the words of phase 3 (D1 v258): the table's
 * short words (« 1 document à ouvrir », « montant à confirmer ») or the banner's (« 1 document
 * du fonds à ouvrir », « le montant de l'engagement à confirmer »). Never empty for `to_complete`.
 */
function lacking(pending: PendingCommitment, x: Texts, words: 'table' | 'banner'): string[] {
  const m = pending.missing
  if (!m) return []
  const table = words === 'table'
  // 1vest's amount to confirm reads as the amount still to confirm (#721 point 26).
  const amount = m.amount || m.amountConfirmation === true
  const setting =
    m.shareClass && amount
      ? table
        ? 'inv.group.figures.missing.part_amount'
        : 'inv.group.complete.part_amount'
      : m.shareClass
        ? table
          ? 'inv.group.figures.missing.part'
          : 'inv.group.complete.part'
        : amount
          ? table
            ? 'inv.group.figures.missing.amount'
            : 'inv.group.complete.amount'
          : null
  return [
    count(
      m.documents,
      table ? 'inv.group.figures.missing.documents' : 'inv.group.complete.documents',
      x,
    ),
    count(
      m.declarations,
      table ? 'inv.group.figures.missing.declarations' : 'inv.group.complete.declarations',
      x,
    ),
    setting ? x.say(setting) : '',
  ].filter(Boolean)
}

/** « 2 signatures à donner » while none is given (D1 v258), then « 1 signature sur 2 ». */
const signaturesWord = (pending: PendingCommitment, x: Texts) =>
  pending.signatures.done === 0
    ? count(pending.signatures.needed, 'inv.group.sign.give', x)
    : x.say('inv.group.figures.pending.signatures', {
        done: pending.signatures.done,
        needed: pending.signatures.needed,
      })

/**
 * « Aucun engagement confirmé. Un engagement de … est à signer : 2 signatures à donner. », « … est
 * à compléter avant signature : 2 documents à ouvrir, 1 groupe de déclarations. », « Un
 * engagement dans … est à compléter avant signature : part et montant à confirmer. » or « … est
 * signé, en attente d'acceptation par 1vest. Il compte dans les chiffres une fois accepté. »
 * (D1 v257 `GroupeEngagementEtats`, v258 `GroupeEngagementCas`, #644). It leads nowhere yet: the
 * commitment and the signing screens of an entity (INV-67, INV-61, INV-68) come with step 3 of
 * #573, and INV-34 « Suivi » is a retail order's.
 */
function Unconfirmed({ pending, x }: { pending: PendingCommitment | undefined; x: Texts }) {
  if (!pending) return <>{x.say('inv.group.figures.nothing')}</>
  const facts = {
    amount: x.euros(pending.amount ?? 0, pending.currency),
    fund: pending.fund.name,
  }
  const what =
    pending.state === 'to_accept'
      ? x.say('inv.group.figures.pending.accept', facts)
      : pending.state === 'to_complete'
        ? completeSentence(pending, facts, x)
        : `${x.say('inv.group.figures.pending', facts)} ${signaturesWord(pending, x)}.`
  return <>{`${x.say('inv.group.figures.none')} ${what}`}</>
}

/**
 * « … est à compléter avant signature : 2 documents à ouvrir, 1 groupe de déclarations. »; with
 * no amount set, no amount (« Un engagement dans … »); with nothing listed, the sentence alone.
 */
function completeSentence(
  pending: PendingCommitment,
  facts: { amount: string; fund: string },
  x: Texts,
) {
  const what = lacking(pending, x, 'table')
  if (what.length === 0) return x.say('inv.group.figures.pending.complete.bare', facts)
  const head =
    pending.amount === null
      ? x.say('inv.group.figures.pending.complete.unset', facts)
      : x.say('inv.group.figures.pending.complete', facts)
  return `${head} ${what.join(', ')}.`
}

/**
 * The fund's row of a commitment not yet confirmed (`Engagements`, D1 v258, the forms of v260).
 * What is left leads nowhere yet, as `Unconfirmed`'s: the screens it opens come with step 3 of
 * #573: « Engagement de 3 000 000 € à signer : 1 signature à donner. », « Engagement de 2 000 000 €
 * signé, en attente d'acceptation par 1vest. Il compte dans les chiffres une fois accepté. »
 */
function pendingLine(pending: PendingCommitment, x: Texts) {
  const amount = x.euros(pending.amount ?? 0, pending.currency)
  if (pending.state === 'to_accept') return x.say('inv.group.figures.line.accept', { amount })
  if (pending.state === 'to_sign') {
    return x.say('inv.group.figures.line.sign', { amount, what: signaturesWord(pending, x) })
  }
  const what = lacking(pending, x, 'table').join(', ')
  return pending.amount === null
    ? x.say('inv.group.figures.line.complete.unset', { what })
    : x.say('inv.group.figures.line.complete', { amount, what })
}

type Counted =
  | 'inv.group.figures.missing.documents'
  | 'inv.group.figures.missing.declarations'
  | 'inv.group.complete.documents'
  | 'inv.group.complete.declarations'
  | 'inv.group.commitments.unset'
  | 'inv.group.sign.give'

/** « 1 document à ouvrir », « 2 documents à ouvrir »; nothing for none. */
const count = (n: number, key: Counted, x: Texts) =>
  n === 0 ? '' : n === 1 ? x.say(`${key}.one`) : x.say(`${key}.many`, { n })

/**
 * The notes under the figures (D1 `Groupe`, `Engagements`): their basis and the date of the NAVs,
 * « à date », the past-performance line (brand guide R2) and, rule 9, the simulated NAVs.
 */
export function GroupNotes({
  view,
  single = false,
  x,
}: {
  view: GroupView
  single?: boolean
  x: Texts
}) {
  return (
    <div className="iv-perf__notes">
      <p>{basisOf(view, x, single)}</p>
      {/* « à date » leans on a value: not said before the first one (D1 v257). */}
      {view.total.value !== null && <p>{x.say('group.figures.note.to_date')}</p>}
      <p>{t('ui.perf.note.past', x.l)}</p>
      <SimulatedMention funds={simulatedFunds(view)} x={x} />
    </div>
  )
}

/**
 * The entities in the table's order: those with a value first, then those with figures but no
 * value communicated yet, then those with nothing confirmed (D1 v257 `GroupeSansValeur`, v258
 * `GroupeEngagementCas`), each kept in the group's order.
 */
function tableOrder(view: GroupView) {
  const byEntity = new Map(view.byEntity.map((e) => [e.holderId, e]))
  const rank = (holderId: string) => {
    const figures = byEntity.get(holderId)
    return !figures ? 2 : figures.value === null ? 1 : 0
  }
  return [...view.entities].sort((a, b) => rank(a.holderId) - rank(b.holderId))
}

/** The funds shown at a simulated NAV, once each, in the table's order (D1 v261). */
export function simulatedFunds(view: GroupView) {
  const funds = new Set<string>()
  for (const entity of tableOrder(view)) {
    for (const line of view.lines) {
      if (line.holderId === entity.holderId && line.simulated) funds.add(line.fund.name)
    }
  }
  return [...funds]
}

/**
 * Rule 9, D1 v261 `MentionSimuleInstit`: the kit's « Exemple de démonstration » tag, then
 * « : valeurs de part simulées pour … », one sentence per simulated fund; nothing when none.
 */
export function SimulatedMention({
  funds,
  className,
  x,
}: {
  funds: string[]
  className?: string
  x: Texts
}) {
  return funds.map((fund) => (
    <p key={fund} className={className}>
      <DemoTag locale={x.l} />
      {x.say('inv.group.simulated', { fund })}
    </p>
  ))
}

/**
 * The basis of the figures (D1 v236 `Groupe`, `Engagements`; v257 `GroupeSansValeur`), as
 * `core`'s spreadsheet writes it: the date of the NAVs; before any value, the day of the sums and
 * what waits for the first one; with a fund without one, the others' date and what it leaves out.
 */
export function basisOf(view: GroupView, x: Texts, single = false) {
  const at = view.figuresAt
  const missing = view.total.unvalued
  // One entity whose values come from one fund: « par le fonds », « sa première valeur »
  // (D1 v261, v262). A commitment still to confirm gives no value, so it does not count.
  const funds = new Set(view.lines.map((l) => l.fund.id)).size
  const oneFund = single && funds === 1
  if (view.total.value === null && missing.length > 0) {
    const [fund] = missing
    return oneFund && fund
      ? x.say('inv.group.note.no_value.fund', { date: x.day(view.today), fund: fund.name })
      : x.say('group.figures.note.no_value', { date: x.day(view.today) })
  }
  if (missing.length > 0 && at) {
    const values =
      at.from === at.to
        ? x.say('group.figures.note.values_one', { date: x.day(at.to) })
        : x.say('group.figures.note.values_span', { from: x.day(at.from), to: x.day(at.to) })
    // One entity's total, not a group's (D1 v262 `EngagementsUneEntiteSansValeur`).
    const one = missing.length === 1
    const key = single
      ? one
        ? 'inv.group.note.missing.one'
        : 'inv.group.note.missing.many'
      : one
        ? 'group.figures.note.missing.one'
        : 'group.figures.note.missing.many'
    return `${values} ${x.say(key, { funds: missing.map((f) => f.name).join(', ') })}`
  }
  return !at
    ? x.say('group.figures.note.net_none')
    : at.from === at.to
      ? x.say(oneFund ? 'inv.group.note.net_one.fund' : 'group.figures.note.net_one', {
          date: x.day(at.to),
        })
      : x.say('group.figures.note.net_span', { from: x.day(at.from), to: x.day(at.to) })
}

/**
 * « Valeur consolidée » (D1 v236 `Groupe`; v257 `GroupeSansValeur`): the group's value at the
 * date of its funds' last NAVs; « Pas encore communiquée » before any; with a fund without one,
 * the others' and which funds wait (« au 30/09/2026, 1 fonds sur 2 : 1vest Scale-up Fund IV n'a
 * pas encore communiqué de valeur »).
 */
export function valueFact(view: GroupView, x: Texts) {
  const at = view.figuresAt
  const total = view.total
  if (total.value === null) {
    return {
      value: x.say('inv.group.value.none'),
      sub: total.unvalued.length > 0 ? x.say('inv.group.value.none.sub') : undefined,
    }
  }
  const of = new Set(view.lines.map((l) => l.fund.id)).size
  const n = total.unvalued.length
  const missing =
    n === 0
      ? ''
      : x.say(n === 1 ? 'inv.group.value.missing.one' : 'inv.group.value.missing.many', {
          n,
          of,
          funds: total.unvalued.map((f) => f.name).join(', '),
        })
  return {
    value: x.money(total.value),
    sub: !at
      ? undefined
      : missing
        ? at.from === at.to
          ? x.say('inv.group.value.partial', { date: x.day(at.to), missing })
          : x.say('inv.group.value.partial.span', {
              from: x.day(at.from),
              to: x.day(at.to),
              missing,
            })
        : at.from === at.to
          ? x.say('inv.group.value.at', { date: x.day(at.to) })
          : x.say('inv.group.value.span', { from: x.day(at.from), to: x.day(at.to) }),
  }
}

/**
 * INV-10's « Portefeuille du groupe » card (D1 v236 `AccueilInstit`; v257 `GroupeSansValeur`):
 * the group's value and its basis; before any value, « Pas encore communiquée », « 1 fonds, qui
 * n'a pas encore communiqué de valeur. Appelé à ce jour : 600 000,00 €. »; with a fund without
 * one, the others' value and which funds wait, as « Vue du groupe » says it.
 */
export function homeCard(view: GroupView, x: Texts) {
  const funds = new Set(view.lines.map((l) => l.fund.id)).size
  const at = view.figuresAt
  const total = view.total
  if (funds === 0) return unconfirmedCard(view.entities, x)
  if (total.value === null) {
    return {
      value: x.say('inv.group.value.none'),
      meta:
        total.unvalued.length > 0
          ? x.say(funds === 1 ? 'inv.group.home.unvalued.one' : 'inv.group.home.unvalued.many', {
              n: funds,
              called: x.money(total.called),
            })
          : x.say(funds === 1 ? 'inv.group.home.meta.none.one' : 'inv.group.home.meta.none', {
              n: funds,
            }),
    }
  }
  const waiting = total.unvalued
  if (waiting.length > 0 && at) {
    // v260 `AccueilInstitValeurEtats`: on how many funds the value stands, then those that wait,
    // by name up to three, by their number beyond.
    const names = waiting.map((f) => f.name)
    const missing =
      names.length === 1
        ? x.say('inv.group.home.missing.one', { funds: names[0] ?? '' })
        : names.length <= 3
          ? x.say('inv.group.home.missing.few', { funds: listed(names, x, 'and') })
          : x.say('inv.group.home.missing.many', { n: names.length })
    const values = { n: funds - waiting.length, of: funds, missing }
    return {
      value: x.money(total.value),
      meta:
        at.from === at.to
          ? x.say('inv.group.home.partial', { ...values, date: x.day(at.to) })
          : x.say('inv.group.home.partial.span', {
              ...values,
              from: x.day(at.from),
              to: x.day(at.to),
            }),
    }
  }
  return {
    value: x.money(total.value),
    meta: !at
      ? x.say(funds === 1 ? 'inv.group.home.meta.none.one' : 'inv.group.home.meta.none', {
          n: funds,
        })
      : at.from === at.to
        ? x.say(funds === 1 ? 'inv.group.home.meta.one' : 'inv.group.home.meta', {
            n: funds,
            date: x.day(at.to),
          })
        : x.say('inv.group.home.meta.span', {
            n: funds,
            from: x.day(at.from),
            to: x.day(at.to),
          }),
  }
}

/**
 * The card before any confirmed commitment (D1 v260 `AccueilInstitValeurEtats`): « Aucun
 * engagement confirmé », what is pending and for whom, and when the value comes.
 */
function unconfirmedCard(entities: GroupEntity[], x: Texts) {
  const pending = entities.flatMap((e) => e.pending.map((p) => ({ entity: e, pending: p })))
  const [one] = pending
  const sums = sumsOf(pending.map((o) => o.pending))
  const states = STATES.filter((state) => sums[state] > 0)
  const open = states.reduce((n, state) => n + sums[state], 0)
  const meta =
    pending.length === 1 && one && one.pending.amount !== null
      ? x.say('inv.group.home.none.one', {
          what: x.say(`inv.group.commitments.item.${one.pending.state}`, {
            amount: x.money(one.pending.amount),
          }),
          entity: one.entity.name,
        })
      : states.length > 0
        ? x.say('inv.group.home.none.many', {
            amount: x.money(open),
            list: states
              .map((state) =>
                x.say(`inv.group.commitments.item.${state}`, { amount: x.money(sums[state]) }),
              )
              .join(', '),
          })
        : x.say('inv.group.home.none.unset')
  return { value: x.say('inv.group.home.none'), meta }
}

/**
 * The banner of a commitment not yet confirmed, on « Vue du groupe » (D1 v236 `Groupe`, D1 v257
 * `GroupeEngagementEtats`, v258 `GroupeEngagementCas`, #644): « À compléter avant signature » with
 * what it lacks, « À signer : 2 signatures à donner » then « 1 signature sur 2 » with who signed
 * and who is left, or « Signé, en attente d'acceptation par 1vest » with who signed and when.
 * `short` when several banners show (D1 v258): the one waiting on 1vest says only that nothing
 * is to be done. Its « Reprendre » and « Ouvrir » come with the screens of step 3.
 */
export function bannerOf(entity: GroupEntity, pending: PendingCommitment, x: Texts, short = false) {
  const where = { fund: pending.fund.name, entity: entity.name }
  if (pending.state === 'to_complete') {
    const items = lacking(pending, x, 'banner')
    const last = items.at(-1) ?? ''
    return {
      icon: 'edit' as const,
      title: x.say('inv.group.complete.title'),
      body:
        items.length === 0
          ? x.say('inv.group.sign.body', where)
          : x.say('inv.group.complete.body', {
              ...where,
              what:
                items.length === 1
                  ? last
                  : x.say('inv.group.complete.and', { a: items.slice(0, -1).join(', '), b: last }),
            }),
    }
  }
  const s = pending.signatures
  if (pending.state === 'to_accept') {
    const signed = !s.lastAt
      ? ''
      : s.needed > 1
        ? x.say('inv.group.accept.signed.many', {
            done: s.done,
            needed: s.needed,
            date: x.day(s.lastAt),
          })
        : s.lastBy?.you
          ? x.say('inv.group.accept.signed.you', { date: x.day(s.lastAt) })
          : s.lastBy
            ? x.say('inv.group.accept.signed.by', { name: s.lastBy.name, date: x.day(s.lastAt) })
            : x.say('inv.group.accept.signed.one', { date: x.day(s.lastAt) })
    return {
      icon: 'hourglass' as const,
      title: x.say('inv.group.accept.title'),
      body: !signed
        ? x.say('inv.group.sign.body', where)
        : x.say(
            short
              ? 'inv.group.accept.body.short'
              : s.needed === 1
                ? 'inv.group.accept.body.one'
                : 'inv.group.accept.body',
            { ...where, signed },
          ),
    }
  }
  return {
    icon: 'signature' as const,
    title:
      s.done === 0
        ? x.say('inv.group.sign.title.give', { give: count(s.needed, 'inv.group.sign.give', x) })
        : x.say('inv.group.sign.title', { done: s.done, needed: s.needed }),
    body: signingText(entity, pending, x),
  }
}

const VOWEL = /^[AEIOUYÀÂÉÈÊËÎÏÔÛÙH]/i
/**
 * A firm's or a fund's name that takes « d’ » rather than « de »: a vowel only, as « Holding »
 * or « Yield » take « de ».
 */
export const ELIDES = /^[AEIOUÀÂÉÈÊËÎÏÔÛÙ]/i

/** « A et B », « A, B et C »; « A ou B » (D1 v260 `GroupeEngagementPhrases`). */
function listed(names: string[], x: Texts, key: 'and' | 'or') {
  if (names.length < 2) return names[0] ?? ''
  return x.say(`inv.group.list.${key}`, {
    a: names.slice(0, -1).join(', '),
    b: names.at(-1) ?? '',
  })
}

/**
 * The « À signer » banner's sentence, by who reads (D1 v258 `GroupeEngagementCas`, v260
 * `GroupeEngagementPhrases`): what was signed, by whom and when, then what is left — the
 * reader's own signature, or who must sign (« Doivent signer », « Reste à signer »), or, when
 * one signature among several is enough, « Une seule signature suffit : … ou … ».
 */
function signingText(entity: GroupEntity, pending: PendingCommitment, x: Texts) {
  const s = pending.signatures
  const parts = [x.say('inv.group.sign.body', { fund: pending.fund.name, entity: entity.name })]
  const [other = ''] = s.left
  const vowel = VOWEL.test(other)
  if (s.yoursAt) {
    // The reader signed: when, then whose signature is left (v258).
    parts.push(x.say('inv.group.sign.yours', { date: x.day(s.yoursAt) }))
    if (s.left.length === 1) {
      parts.push(
        x.say(vowel ? 'inv.group.sign.left.one.vowel' : 'inv.group.sign.left.one', { name: other }),
      )
    } else if (s.left.length > 1) {
      parts.push(x.say('inv.group.sign.left.many', { names: listed(s.left, x, 'and') }))
    }
    return parts.join(' ')
  }
  // Who signed last, when another did (« Aurélie Montclar a signé le 15/12/2026. »).
  if (s.done > 0 && s.lastAt && s.lastBy && !s.lastBy.you) {
    parts.push(x.say('inv.group.sign.by', { name: s.lastBy.name, date: x.day(s.lastAt) }))
  }
  const names = [...(s.youLeft ? [x.say('inv.group.sign.you.name')] : []), ...s.left]
  const left = s.needed - s.done
  if (names.length > left) {
    // A choice among the signatories: one signature is enough, or more who may give them.
    parts.push(
      left === 1
        ? x.say('inv.group.sign.either', { names: listed(names, x, 'or') })
        : x.say('inv.group.sign.among', { names: names.join(', ') }),
    )
  } else if (s.youLeft && s.left.length === 0) {
    parts.push(x.say('inv.group.sign.you'))
  } else if (s.youLeft) {
    parts.push(
      s.left.length === 1
        ? x.say(vowel ? 'inv.group.sign.you_and.vowel' : 'inv.group.sign.you_and', { name: other })
        : x.say('inv.group.sign.you_and.many', { names: listed(s.left, x, 'and') }),
    )
  } else if (s.left.length > 0) {
    parts.push(
      x.say(s.done === 0 ? 'inv.group.sign.must' : 'inv.group.sign.rest', {
        names: listed(s.left, x, 'and'),
      }),
    )
  }
  return parts.join(' ')
}
