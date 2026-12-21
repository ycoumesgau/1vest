import { describe, expect, it } from 'vitest'
import { loadFixtures } from './fixtures'
import { crossCheck, type Session, toolsFor } from './tools'

const f = loadFixtures()
type Exec = { execute: (input: unknown, options: unknown) => Promise<unknown> }
const run = (session: Session, tool: string, input: Record<string, unknown> = {}) => {
  const t = (toolsFor(f, session) as Record<string, Exec>)[tool]
  if (!t) throw new Error(`${tool} not offered`)
  return t.execute(input, { toolCallId: 'test', messages: [] }) as Promise<Record<string, unknown>>
}

const investor: Session = { audience: 'investor', holder: 'client-1' }
const adviser: Session = { audience: 'adviser', adviser: 'adviser' }
const head: Session = { audience: 'adviser', adviser: 'adviser-admin' }
const compliance: Session = { audience: 'backoffice', staff: 'compliance' }
const middleOffice: Session = { audience: 'backoffice', staff: 'middle_office' }
/** The seed's adviser of Cabinet Lormel Conseil, a firm with no client in the bench. */
const outsider: Session = { audience: 'adviser', adviser: 'other-adviser' }

describe('the bench tools', () => {
  it('offer each audience its catalogue only', () => {
    const names = (s: Session) => Object.keys(toolsFor(f, s))
    expect(names(investor).includes('list_clients')).toBe(false)
    expect(names(investor).includes('summarise_investor_file')).toBe(false)
    expect(names(investor).includes('explain_term')).toBe(true)
    expect(names(adviser).includes('cross_check_file')).toBe(false)
    expect(names(adviser).includes('list_clients')).toBe(true)
    expect(names(compliance).includes('get_portfolio')).toBe(false)
    expect(names(compliance).includes('cross_check_file')).toBe(true)
  })

  it('give an investor her own holder only', async () => {
    expect((await run(investor, 'get_portfolio')).holder).toBe('client-1')
    expect((await run(investor, 'get_portfolio', { client: 'Léonie Barthès' })).error).toBe(
      'not_allowed',
    )
  })

  it('give every adviser of the firm its clients, and an adviser of another firm none', async () => {
    expect((await run(adviser, 'get_portfolio', { client: 'Camille Vasseur' })).holder).toBe(
      'client-1',
    )
    // Foundations, principle 4 [D]: Maëlle Quintrel's referent is the head, the firm sees her.
    expect((await run(adviser, 'get_portfolio', { client: 'Maëlle Quintrel' })).holder).toBe(
      'client-quintrel',
    )
    expect((await run(head, 'get_portfolio', { client: 'Maëlle Quintrel' })).holder).toBe(
      'client-quintrel',
    )
    expect((await run(adviser, 'get_portfolio')).error).toBe('client_required')
    const listed = (await run(adviser, 'list_clients')).clients as { name: string }[]
    expect(listed.length).toBe(f.firm.clients.length)
    expect((await run(outsider, 'get_portfolio', { client: 'Camille Vasseur' })).error).toBe(
      'not_allowed',
    )
    expect((await run(outsider, 'list_clients')).clients).toEqual([])
    const actions = await run(outsider, 'list_my_actions')
    expect([...(actions.waitingOnYou as []), ...(actions.waitingOnOthers as [])]).toEqual([])
  })

  it('give the middle office a file without what only compliance reads', async () => {
    const full = (await run(compliance, 'summarise_investor_file', { holder: 'Camille Vasseur' }))
      .file as Record<string, unknown>
    expect('pep' in full && 'vigilance' in full).toBe(true)
    const open = (await run(middleOffice, 'summarise_investor_file', { holder: 'Camille Vasseur' }))
      .file as Record<string, unknown>
    expect(['pep', 'vigilance', 'screeningAtApproval'].some((k) => k in open)).toBe(false)
    const checks = (
      (await run(middleOffice, 'cross_check_file', { holder: 'Camille Vasseur' })).findings as {
        check: string
      }[]
    ).map((x) => x.check)
    expect(checks.includes('screening_hit_against_declared_pep_status')).toBe(false)
    expect(
      (await run(middleOffice, 'explain_screening_hit', { holder: 'Camille Vasseur' })).error,
    ).toBe('not_allowed')
    const hit = await run(compliance, 'explain_screening_hit', { holder: 'Camille Vasseur' })
    expect((hit.hit as { scorePercent: number }).scorePercent).toBe(78)
  })

  it('value a holding at its share class’s latest NAV', async () => {
    const p = (await run(investor, 'get_portfolio')) as {
      positions: { fund: string; units: number; valueEur: number; nav: { value: number } }[]
      totalValueEur: number
    }
    const vce = p.positions.find((x) => x.fund === 'onevest-capital-europe-3')
    expect(vce?.valueEur).toBe(Math.round((vce?.units ?? 0) * (vce?.nav.value ?? 0) * 100) / 100)
    const sum = p.positions.reduce((s, x) => s + x.valueEur, 0)
    expect(p.totalValueEur).toBe(Math.round(sum * 100) / 100)
  })

  it('answer « not in the lexicon » rather than a definition', async () => {
    const out = await run(investor, 'explain_term', { term: 'carried interest' })
    expect(out.found).toBe(false)
    expect('short' in out).toBe(false)
  })

  it('refuse a view outside the closed list', async () => {
    const view = toolsFor(f, investor).render_view as unknown as {
      inputSchema: { safeParse: (v: unknown) => { success: boolean } }
    }
    const ok = {
      title: 'x',
      components: [
        {
          type: 'donut',
          title: 't',
          unit: 'EUR',
          slices: [{ label: 'a', value: 1 }],
          source: 'get_portfolio',
        },
      ],
    }
    expect(view.inputSchema.safeParse(ok).success).toBe(true)
    expect(
      view.inputSchema.safeParse({
        ...ok,
        components: [{ ...ok.components[0], type: 'pie_chart' }],
      }).success,
    ).toBe(false)
    expect(view.inputSchema.safeParse({ ...ok, html: '<div/>' }).success).toBe(false)
  })

  it('flag what compliance must check in client 1’s file, deciding nothing', () => {
    const flags = crossCheck(f)
      .filter((x) => x.status === 'flag')
      .map((x) => x.check)
    expect(flags).toEqual([
      'identity_document_valid_until_next_review',
      'screening_hit_against_declared_pep_status',
    ])
  })
})
