import { quarterOf } from './retro'
import type { Words } from './say'

/**
 * BO-84 « Lancer un trimestre » (D3 v145 `BO-84-apercu`): the choices and the preview `core`
 * computes (`GET /v1/backoffice/retro-runs/choices`, `…/preview`), and what the page says of
 * them. Pure: the page and its tests read the same sentences.
 */

export type HoldReason =
  | 'attestation_missing'
  | 'bank_details_unverified'
  | 'agreement_not_in_force'
  | 'firm_not_registered'

export type RunPeriod = { start: string; end: string; year: number; q: number; days: number }
export type RunFund = { id: string; name: string; shortName: string }

export type RunChoices = {
  quarters: (RunPeriod & { state: 'open' | 'issued' | 'not_ended' | 'not_next' })[]
  funds: RunFund[]
}

export type RunFirm = {
  id: string
  name: string
  lines: number
  amount: number
  holdReasons: HoldReason[]
  billing: { changedOn: string | null; missing: boolean } | null
  agreement: {
    status: 'draft' | 'in_force' | 'suspended' | 'ended' | null
    endsOn: string | null
  } | null
}

export type RunPreview = {
  period: RunPeriod
  funds: RunFund[]
  totals: { firms: number; lines: number; amount: number; held: { amount: number; count: number } }
  firms: RunFirm[]
  withoutFirm: {
    holderId: string
    name: string
    shareClassId: string
    fundShortName: string
    classCode: string
    unitsScaled: number
    amount: number | null
  }[]
  ratesAboveMax: {
    firmId: string
    firmName: string
    shareClassId: string
    rateBp: number
    capBp: number
  }[]
  shared: {
    holderId: string
    name: string
    shareClassId: string
    fundShortName: string
    classCode: string
    firms: { id: string; name: string; days: number }[]
    changedOn: string | null
  }[]
  bases: {
    shareClassId: string
    fundName: string
    fundShortName: string
    classCode: string
    base: string
    navDate: string | null
  }[]
}

export type RunAnomalyWords = { key: string; title: string; detail: string; firmId: string | null }

/** « Honorine Castel et Firmin Delcourt »: names joined as the language joins a list. */
export const joined = (names: string[], w: Pick<Words, 'locale'>) =>
  new Intl.ListFormat(w.locale === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'long',
    type: 'conjunction',
  }).format(names)

/**
 * The anomalies, in D3's order: the holdings with no firm (one line), then what will hold each
 * statement (agreement, account, attestation), then a rate above a maximum.
 */
export function runAnomalies(p: RunPreview, w: Words): RunAnomalyWords[] {
  const { say } = w
  const out: RunAnomalyWords[] = []
  if (p.withoutFirm.length > 0) {
    const byClass = new Map<string, RunPreview['withoutFirm']>()
    for (const x of p.withoutFirm)
      byClass.set(x.shareClassId, [...(byClass.get(x.shareClassId) ?? []), x])
    const who = [...byClass.values()]
      .map((xs) =>
        say('bo.run.loose.who', {
          names: joined(
            xs.map((x) => x.name),
            w,
          ),
          fund: xs[0]?.fundShortName ?? '',
          class: xs[0]?.classCode ?? '',
        }),
      )
      .join(say('bo.run.anomaly.loose.separator'))
    const amounts = p.withoutFirm.map((x) => x.amount).filter((a): a is number => a !== null)
    const n = p.withoutFirm.length
    out.push({
      key: 'loose',
      firmId: null,
      title: say(n === 1 ? 'bo.run.loose.title.one' : 'bo.run.loose.title.many', { n }),
      detail:
        amounts.length > 0
          ? say('bo.run.loose.detail.amount', {
              who,
              amount: w.money(amounts.reduce((s, a) => s + a, 0)),
            })
          : say('bo.run.loose.detail', { who }),
    })
  }
  // D3 v145 `BO-84-apercu`: the ended agreements, then the accounts to check, then the
  // attestations missing; firm by firm within each kind.
  const kinds: HoldReason[] = [
    'agreement_not_in_force',
    'bank_details_unverified',
    'attestation_missing',
    'firm_not_registered',
  ]
  const held = kinds.flatMap((reason) =>
    p.firms.filter((f) => f.holdReasons.includes(reason)).map((f) => ({ f, reason })),
  )
  for (const { f, reason } of held) {
    const key = `${f.id}:${reason}`
    if (reason === 'attestation_missing')
      out.push({
        key,
        firmId: f.id,
        title: say('bo.run.held.attestation.title', { firm: f.name, year: p.period.year }),
        detail: say('bo.run.held.attestation.detail'),
      })
    else if (reason === 'bank_details_unverified')
      out.push({
        key,
        firmId: f.id,
        title: say(
          f.billing?.missing ? 'bo.run.held.billing.missing.title' : 'bo.run.held.billing.title',
          { firm: f.name },
        ),
        detail: f.billing?.changedOn
          ? say('bo.run.held.billing.detail', { date: w.date(f.billing.changedOn) })
          : say('bo.run.held.detail'),
      })
    else if (reason === 'agreement_not_in_force')
      out.push({
        key,
        firmId: f.id,
        title:
          f.agreement?.endsOn && f.agreement.status !== 'suspended'
            ? say('bo.run.held.agreement.ended.title', {
                firm: f.name,
                date: w.date(f.agreement.endsOn),
              })
            : say(
                f.agreement?.status === 'suspended'
                  ? 'bo.run.held.agreement.suspended.title'
                  : 'bo.run.held.agreement.title',
                { firm: f.name },
              ),
        detail: say('bo.run.held.detail'),
      })
  }
  for (const r of p.ratesAboveMax) {
    const fund = p.bases.find((b) => b.shareClassId === r.shareClassId)?.fundShortName ?? ''
    out.push({
      key: `rate:${r.firmId}:${r.shareClassId}`,
      firmId: r.firmId,
      title: say('bo.run.rate.title', { firm: r.firmName, fund }),
      detail: say('bo.run.rate.detail'),
    })
  }
  return out
}

/** The note under the table: what a line is, each fund's base, and the rates checked. */
export function basesNote(p: RunPreview, w: Words): string {
  const { say } = w
  const seen = new Set<string>()
  const bases = p.bases
    .filter((b) => {
      if (seen.has(b.fundName)) return false
      seen.add(b.fundName)
      return true
    })
    .map((b) =>
      b.base === 'nav_share'
        ? b.navDate
          ? say('bo.run.note.base.nav_share', { fund: b.fundName, date: w.date(b.navDate) })
          : say('bo.run.note.base.nav_share.none', { fund: b.fundName })
        : say(`bo.run.note.base.${b.base}`, { fund: b.fundName }),
    )
  return [
    say('bo.run.note.lines'),
    ...bases,
    ...(p.ratesAboveMax.length === 0 ? [say('bo.run.note.rates.none')] : []),
  ].join(' ')
}

/**
 * The note of the holdings two firms shared during the quarter, or null, in D3's shape: the
 * holdings that changed firm on the same day between the same firms, then that day, then each
 * firm's days. « Antoine Mercadier, VCE 3 part A, et Corentin Mercadier, VFO 3 part A, ont
 * changé de cabinet le 16/08/2026. 46 jours pour Cabinet Lormel Conseil, 46 jours pour
 * Hélianthe Patrimoine. »
 */
export function sharedNote(p: RunPreview, w: Words): string | null {
  const { say } = w
  if (p.shared.length === 0) return null
  const groups = new Map<string, { holdings: string[]; date: string; days: string }>()
  for (const s of p.shared) {
    const days = s.firms
      .map((f) => say('bo.run.note.shared.days', { n: f.days, firm: f.name }))
      .join(', ')
    const date = s.changedOn ? w.date(s.changedOn) : ''
    const key = `${date}|${days}`
    const group = groups.get(key) ?? { holdings: [], date, days }
    group.holdings.push(
      say('bo.run.note.shared.holding', {
        name: s.name,
        fund: s.fundShortName,
        class: s.classCode,
      }),
    )
    groups.set(key, group)
  }
  const list = [...groups.values()]
    .map((g) =>
      say(
        // No change in the quarter (two firms' orders on one holding): no day to say.
        `bo.run.note.shared.group.${g.holdings.length === 1 ? 'one' : 'many'}${g.date ? '' : '.undated'}`,
        {
          holdings: [g.holdings.slice(0, -1).join(', '), g.holdings.at(-1) ?? '']
            .filter(Boolean)
            .join(say('bo.run.note.shared.and')),
          date: g.date,
          days: g.days,
        },
      ),
    )
    .join(' ')
  const n = p.shared.length
  return say(n === 1 ? 'bo.run.note.shared.one' : 'bo.run.note.shared.many', { n, list })
}

/** « 3e trimestre 2026, du 01/07 au 30/09/2026 : 92 jours. 3 fonds. » */
export function runSummary(p: Pick<RunPreview, 'period' | 'funds'>, w: Words): string {
  const n = p.funds.length
  return w.say(n === 1 ? 'bo.run.summary.one' : 'bo.run.summary.many', {
    quarter: quarterOf(p.period.start, w),
    from: w.date(p.period.start).slice(0, 5),
    to: w.date(p.period.end),
    days: p.period.days,
    n,
  })
}
