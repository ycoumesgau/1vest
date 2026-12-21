import { simulateReadableStream } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { restoreCheckpoint } from '../demo/checkpoints'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { assistantTools, resolveView, toolNamesFor } from './catalogue'
import { openConversation } from './conversations'
import { instructions } from './prompt'
import {
  DRAFT_PROPOSED,
  type DraftInput,
  decideDraft,
  proposeDraft,
  readDraft,
  SUGGESTION_ACCEPTED,
  SUGGESTION_DISMISSED,
} from './proposals'
import { READ_TOOLS, type ToolContext } from './tools'
import { takeTurn } from './turns'

/**
 * The compliance copilot (BO-46, #437): its reads of a file in review, under BO-41's rights, its
 * draft request kept as a proposal, and the acceptance or dismissal of that draft, each logged.
 * Its file is S-A's at the checkpoint « à contrôler »: client 1's file reopened by a namesake.
 */
let kit: Kit
let fileId: string
let subscriptionId: string
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: TEST_SECRET,
  DEMO_PRESENTER_CODE: 'presenter-code-of-the-test',
}

beforeAll(async () => {
  kit = await openKit()
  const done = value(
    await restoreCheckpoint(
      kit.db,
      await kit.as(PEOPLE.admin, 'backoffice'),
      'retail_to_check',
      { confirm: 'retail_to_check', code: env.DEMO_PRESENTER_CODE },
      env,
      kit.storage,
    ),
  )
  subscriptionId = done.subscriptionId
  const [sub] = await kit.db
    .select({ holderId: t.subscription.holderId })
    .from(t.subscription)
    .where(eq(t.subscription.id, subscriptionId))
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(
      and(
        eq(t.investorFile.holderId, sub?.holderId as string),
        eq(t.investorFile.isCurrent, 'yes'),
      ),
    )
  fileId = file?.id as string
}, 180_000)
afterAll(async () => kit?.close())

const lexicon = async () => []

const ctxOf = async (
  userId: string,
  audience: 'investor' | 'partner' | 'backoffice',
  context: Record<string, unknown> = {},
): Promise<ToolContext> => ({
  db: kit.db,
  rights: await kit.rights(userId, audience),
  locale: 'fr',
  lexicon,
  today: '2026-12-01',
  context,
})

const run = (ctx: ToolContext, name: string, input: Record<string, unknown> = {}) => {
  const tool = READ_TOOLS[name]
  if (!tool) throw new Error(`no tool ${name}`)
  return tool.run(ctx, input) as Promise<Record<string, unknown>>
}

/** What a tool of the catalogue needs to run at all. */
const NEEDS: Record<string, Record<string, unknown>> = {
  get_fund: { fund: 'VCE 3' },
  get_nav_history: { fund: 'VCE 3' },
  search_fund_documents: { query: 'frais' },
  explain_term: { term: 'DPI' },
  get_client_summary: { client: 'Camille Vasseur' },
  get_subscription_status: { holder: 'Camille Vasseur' },
}

/** The line a staff read of a file leaves in the register (`access/authorize.ts`). */
const STAFF_READ = 'staff.read'

const COPILOT = ['summarise_investor_file', 'cross_check_file', 'explain_screening_hit']

const draft = (over: Partial<DraftInput> = {}): DraftInput => ({
  subject: { kind: 'piece', piece: 'proof_of_address' },
  addressee: 'investor',
  summary: 'Demander à la cliente un justificatif de domicile récent.',
  message: 'Bonjour, pourriez-vous déposer un justificatif de domicile de moins de trois mois ?',
  ...over,
})

/** Every table of the domain, as a digest of its rows: what a tool would have changed. */
async function digests(): Promise<Map<string, string>> {
  const tables = (await kit.db.execute(
    sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'app' AND table_type = 'BASE TABLE' ORDER BY table_name`,
  )) as unknown as { rows: { table_name: string }[] }
  const out = new Map<string, string>()
  for (const { table_name } of tables.rows) {
    const r = (await kit.db.execute(
      sql.raw(
        `SELECT count(*)::text || ':' || coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), '') AS d FROM app."${table_name}" x`,
      ),
    )) as unknown as { rows: { d: string }[] }
    out.set(table_name, r.rows[0]?.d ?? '')
  }
  return out
}

describe('no tool of the staff copilot writes a status or a field', () => {
  // First of the file: the file is as the checkpoint left it, so a status set by a tool shows.
  it('leaves every table as it was, but the draft and its line', async () => {
    const ctx = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
    const tools = assistantTools(ctx)
    // A draft already waiting: no tool may decide it, nor change it.
    await kit.db.insert(t.aiProposal).values({
      userId: PEOPLE.compliance,
      tool: 'draft_request',
      content: { target: 'file', targetId: fileId, summary: 'Earlier draft.' },
    })
    const earlier = await kit.db.select().from(t.aiProposal)
    const before = await digests()
    const [proposalsBefore] = await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.aiProposal)
    const [linesBefore] = await kit.db
      .select({ n: sql<number>`max(seq)::int` })
      .from(t.timelineEvent)
    const inputs: Record<string, unknown> = {
      draft_request: draft(),
      render_view: {
        title: 'Clients',
        components: [
          { type: 'data_table', source: { tool: 'list_clients', input: {}, dataset: 'table' } },
        ],
      },
    }
    for (const [name, tool] of Object.entries(tools)) {
      const input = inputs[name] ?? NEEDS[name] ?? {}
      const out = await tool.execute?.(input as never, { toolCallId: name, messages: [] } as never)
      expect(out, name).toBeTruthy()
    }
    await resolveView(ctx, inputs.render_view)
    const after = await digests()
    const changed = [...after.keys()].filter((k) => after.get(k) !== before.get(k))
    expect(changed.sort()).toEqual(['ai_proposal', 'timeline_event'])
    const [proposalsAfter] = await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.aiProposal)
    expect((proposalsAfter?.n ?? 0) - (proposalsBefore?.n ?? 0)).toBe(1)
    const kept = await kit.db.select().from(t.aiProposal)
    for (const row of earlier) {
      expect(JSON.stringify(kept.find((k) => k.id === row.id))).toBe(JSON.stringify(row))
    }
    const added = await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(sql`${t.timelineEvent.seq} > ${linesBefore?.n ?? 0}`)
    // A staff read of a file is traced in the register of reads (`staff.read`), as on BO-41.
    const writes = added.map((l) => l.action).filter((a) => a !== STAFF_READ)
    expect(writes).toEqual([DRAFT_PROPOSED])
  })
})

describe('the copilot’s catalogue', () => {
  it('is the back office’s alone', async () => {
    const office = toolNamesFor('backoffice')
    for (const name of [...COPILOT, 'draft_request']) {
      expect(office.includes(name)).toBe(true)
      expect(toolNamesFor('investor').includes(name)).toBe(false)
      expect(toolNamesFor('partner').includes(name)).toBe(false)
    }
    const held = Object.keys(
      assistantTools(await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })),
    )
    expect(held.sort()).toEqual([...office].sort())
    // Only the copilot beside a file shows a draft: the copilot's page (BO-95) holds none.
    const page = Object.keys(assistantTools(await ctxOf(PEOPLE.compliance, 'backoffice')))
    expect(page.includes('draft_request')).toBe(false)
    expect(page.includes('summarise_investor_file')).toBe(true)
    const adviser = Object.keys(assistantTools(await ctxOf(PEOPLE.adviser, 'partner')))
    expect(adviser.includes('draft_request')).toBe(false)
  })

  it('tells the copilot what it never does', async () => {
    const said = instructions({
      rights: await kit.rights(PEOPLE.compliance, 'backoffice'),
      locale: 'fr',
      channel: 'chat',
      today: '2026-12-01',
      context: { file: fileId },
    })
    expect(said.includes('never decide or propose a risk level')).toBe(true)
    expect(said.includes('draft_request')).toBe(true)
    const page = instructions({
      rights: await kit.rights(PEOPLE.compliance, 'backoffice'),
      locale: 'fr',
      channel: 'chat',
      today: '2026-12-01',
    })
    expect(page.includes('never decide or propose a risk level')).toBe(true)
    expect(page.includes('call draft_request')).toBe(false)
    expect(page.includes('« le criblage » for the screening')).toBe(true)
    expect(page.includes('nor a field’s code such as « proof.date »')).toBe(true)
    const investor = instructions({
      rights: await kit.rights(PEOPLE.client, 'investor'),
      locale: 'fr',
      channel: 'chat',
      today: '2026-12-01',
    })
    expect(investor.includes('draft_request')).toBe(false)
    expect(investor.includes('nor a field’s code such as « proof.date »')).toBe(true)
  })
})

describe('the copilot reads the file as BO-41 does', () => {
  it('summarises the file it was opened from, with each piece and no risk level', async () => {
    const ctx = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
    const out = await run(ctx, 'summarise_investor_file')
    expect(out.fileId).toBe(fileId)
    expect(out.holder).toBe('Camille Vasseur')
    expect(Array.isArray(out.pieces)).toBe(true)
    const said = JSON.stringify(out)
    for (const word of ['vigilance', 'riskScore', 'riskReasons', 'risk_score']) {
      expect(said.includes(word)).toBe(false)
    }
    const screening = out.screening as { shown: boolean; possibleMatches: unknown[] }
    expect(screening.shown).toBe(true)
    expect(screening.possibleMatches.length).toBe(1)
  })

  it('finds the file by its holder’s name from the copilot’s page', async () => {
    const ctx = await ctxOf(PEOPLE.compliance, 'backoffice')
    expect((await run(ctx, 'summarise_investor_file', { file: 'Camille Vasseur' })).fileId).toBe(
      fileId,
    )
    expect((await run(ctx, 'summarise_investor_file')).error).toBe('which_file')
  })

  it('keeps the screening compliance’s: the middle office reads the file, not the match', async () => {
    const ctx = await ctxOf(PEOPLE.middle, 'backoffice', { file: fileId })
    const out = await run(ctx, 'summarise_investor_file')
    expect((out.screening as { shown: boolean }).shown).toBe(false)
    expect((await run(ctx, 'explain_screening_hit')).error).toBe('not_allowed')
  })

  it('reads nothing for a session without the file’s read', async () => {
    for (const [user, audience] of [
      [PEOPLE.sales, 'backoffice'],
      [PEOPLE.admin, 'backoffice'],
    ] as const) {
      const ctx = await ctxOf(user, audience, { file: fileId })
      for (const name of COPILOT) expect((await run(ctx, name)).error).toBe('not_found')
    }
  })

  it('explains the match: the name close, what differs, and that the decision is hers', async () => {
    const ctx = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
    const out = await run(ctx, 'explain_screening_hit')
    const [m] = out.matches as {
      listedName: string
      holderName: string
      scorePercent: number
      decision: string
      birthDate: { is: string }
    }[]
    expect(m?.listedName).toBe('Camille Vasseur')
    expect(m?.holderName).toBe('Camille Vasseur')
    expect(m?.scorePercent).toBe(78)
    expect(m?.decision).toBe('pending')
    // The namesake of the checkpoint carries no birth date: not known, never « same ».
    expect(m?.birthDate.is).toBe('unknown')
    expect(String(out.note).includes('never a decision')).toBe(true)
  })

  it('lists the inconsistencies and what expires, without a verdict', async () => {
    const ctx = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
    const out = await run(ctx, 'cross_check_file')
    expect(out.fileId).toBe(fileId)
    expect(out.expiringBefore).toBe('2027-03-01')
    for (const key of ['inconsistencies', 'pointsOfTheDeclaration', 'expired', 'expiring']) {
      expect(Array.isArray(out[key])).toBe(true)
    }
  })

  it('says which pieces expired or expire before the horizon, from the file’s own pieces', async () => {
    const rows = await kit.db
      .insert(t.requirement)
      .values(
        [
          ['identity_document', '2026-11-20'],
          ['proof_of_address', '2027-02-10'],
          ['second_identity_document', '2031-05-10'],
        ].map(([kind, expiresOn]) => ({
          investorFileId: fileId,
          kind: kind as string,
          status: 'accepted' as const,
          expiresOn,
        })),
      )
      .returning({ id: t.requirement.id })
    try {
      const ctx = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
      const out = (await run(ctx, 'cross_check_file')) as Record<string, { pieceId: string }[]>
      expect(out.expired?.map((p) => p.pieceId)).toEqual([rows[0]?.id])
      expect(out.expiring?.map((p) => p.pieceId)).toEqual([rows[1]?.id])
      const summary = await run(ctx, 'summarise_investor_file')
      const said = JSON.stringify(summary.pieces)
      // The automatic reading's own proposal is never the copilot's to give (foundations 11.2).
      for (const word of ['"proposed"', '"reason"', '"decision"']) {
        expect(said.includes(word)).toBe(false)
      }
    } finally {
      await kit.db.delete(t.requirement).where(
        inArray(
          t.requirement.id,
          rows.map((r) => r.id),
        ),
      )
    }
  })
})

describe('the draft request', () => {
  it('is kept as a proposal of compliance on the file, and logged, nothing else written', async () => {
    const ctx = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
    const out = (await proposeDraft(ctx, draft())) as { draft: { id: string; target: string } }
    expect(out.draft.target).toBe('file')
    const [row] = await kit.db.select().from(t.aiProposal).where(eq(t.aiProposal.id, out.draft.id))
    expect(row?.status).toBe('proposed')
    expect(row?.tool).toBe('draft_request')
    const lines = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, out.draft.id))
    expect(lines.map((l) => [l.action, l.visibleToClient])).toEqual([[DRAFT_PROPOSED, 'no']])
    // The draft's words stay out of the register.
    expect(JSON.stringify(lines).includes('justificatif')).toBe(false)
  })

  it('is refused where its user may not open the request', async () => {
    const middle = await ctxOf(PEOPLE.middle, 'backoffice', { file: fileId })
    expect(((await proposeDraft(middle, draft())) as { error: string }).error).toBe('not_allowed')
    const compliance = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
    const line = await proposeDraft(compliance, draft({ subject: { kind: 'line', line: 12 } }))
    expect((line as { error: string }).error).toBe('invalid')
    const nowhere = await proposeDraft(await ctxOf(PEOPLE.compliance, 'backoffice'), draft())
    expect((nowhere as { error: string }).error).toBe('which_subject')
  })

  it('refuses every case BO-24 would refuse, and writes nothing then', async () => {
    const count = async () => {
      const [p] = await kit.db.select({ n: sql<number>`count(*)::int` }).from(t.aiProposal)
      // A staff read of the order is traced (`staff.read`): any other line is a write.
      const [l] = await kit.db
        .select({ n: sql<number>`count(*)::int` })
        .from(t.timelineEvent)
        .where(sql`${t.timelineEvent.action} <> ${STAFF_READ}`)
      return `${p?.n}:${l?.n}`
    }
    const onOrder = { subscription: subscriptionId }
    const cases: [string, string, Record<string, unknown>, Partial<DraftInput>, string][] = [
      // Only a user the order offers « Demander un élément » to drafts on it.
      [
        'compliance on the order',
        PEOPLE.compliance,
        onOrder,
        { subject: { kind: 'line', line: 12 } },
        'not_allowed',
      ],
      [
        'sales on the order',
        PEOPLE.sales,
        onOrder,
        { subject: { kind: 'line', line: 12 } },
        'not_allowed',
      ],
      [
        'admin on the order',
        PEOPLE.admin,
        onOrder,
        { subject: { kind: 'line', line: 12 } },
        'not_allowed',
      ],
      ['the middle office on the file', PEOPLE.middle, { file: fileId }, {}, 'not_allowed'],
      [
        'a control line on a file',
        PEOPLE.compliance,
        { file: fileId },
        { subject: { kind: 'line', line: 12 } },
        'invalid',
      ],
      [
        'a file’s request to the adviser',
        PEOPLE.compliance,
        { file: fileId },
        { addressee: 'adviser' },
        'invalid',
      ],
      ['no subject', PEOPLE.compliance, {}, {}, 'which_subject'],
      ['an id that is no id', PEOPLE.compliance, {}, { target: 'file', id: 'nope' }, 'not_found'],
    ]
    for (const [name, user, context, over, error] of cases) {
      const before = await count()
      const out = await proposeDraft(await ctxOf(user, 'backoffice', context), draft(over))
      expect((out as { error?: string }).error, name).toBe(error)
      expect(await count(), name).toBe(before)
    }
  })

  it('is refused, and not taken up, on a file BO-24 does not open a request on', async () => {
    const ctx = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
    const out = (await proposeDraft(ctx, draft())) as { draft: { id: string } }
    const [was] = await kit.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
    await kit.db
      .update(t.investorFile)
      .set({ status: 'draft' })
      .where(eq(t.investorFile.id, fileId))
    try {
      expect(((await proposeDraft(ctx, draft())) as { error: string }).error).toBe('not_now')
      const rights = await kit.rights(PEOPLE.compliance, 'backoffice')
      const taken = await decideDraft(kit.db, rights, out.draft.id, 'accept')
      expect(taken.ok ? 200 : taken.status).toBe(409)
      const [row] = await kit.db
        .select({ status: t.aiProposal.status })
        .from(t.aiProposal)
        .where(eq(t.aiProposal.id, out.draft.id))
      expect(row?.status).toBe('proposed')
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ status: was?.status ?? 'approved' })
        .where(eq(t.investorFile.id, fileId))
    }
  })

  it('drafts for the middle office from the file, on the holder’s subscription', async () => {
    const ctx = await ctxOf(PEOPLE.middle, 'backoffice', { file: fileId })
    const summary = await run(ctx, 'summarise_investor_file')
    const orders = summary.subscriptions as { subscriptionId: string; canRequest: boolean }[]
    expect(orders.find((o) => o.subscriptionId === subscriptionId)?.canRequest).toBe(true)
    const out = (await proposeDraft(
      ctx,
      draft({ target: 'subscription', id: subscriptionId, subject: { kind: 'line', line: 3 } }),
    )) as { draft: { target: string; targetId: string } }
    expect(out.draft.target).toBe('subscription')
    expect(out.draft.targetId).toBe(subscriptionId)
    // Compliance reads the same orders, and may not ask on them (BO-24 on a subscription).
    const compliance = await run(
      await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId }),
      'summarise_investor_file',
    )
    const theirs = compliance.subscriptions as { subscriptionId: string; canRequest: boolean }[]
    expect(theirs.find((o) => o.subscriptionId === subscriptionId)?.canRequest).toBe(false)
  })

  it('drafts on a subscription for the middle office, from a control line', async () => {
    const ctx = await ctxOf(PEOPLE.middle, 'backoffice', { subscription: subscriptionId })
    const out = (await proposeDraft(ctx, draft({ subject: { kind: 'line', line: 12 } }))) as {
      draft: { id: string; target: string; targetId: string }
    }
    expect(out.draft.target).toBe('subscription')
    expect(out.draft.targetId).toBe(subscriptionId)
    const read = value(
      await readDraft(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), out.draft.id),
    )
    expect(read.subject).toEqual({ kind: 'line', line: 12 })
    // Another user's draft is not found.
    expect(
      refusal(
        await readDraft(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), out.draft.id),
      ),
    ).toEqual({ ok: false, status: 404 })
  })

  it('is taken up once, and the file’s history says so', async () => {
    const ctx = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
    const out = (await proposeDraft(ctx, draft())) as { draft: { id: string } }
    const rights = await kit.rights(PEOPLE.compliance, 'backoffice')
    const taken = value(await decideDraft(kit.db, rights, out.draft.id, 'accept'))
    expect(taken.status).toBe('accepted')
    const again = await decideDraft(kit.db, rights, out.draft.id, 'dismiss')
    expect(again.ok ? 200 : again.status).toBe(409)
    const other = await decideDraft(
      kit.db,
      await kit.rights(PEOPLE.compliance2, 'backoffice'),
      out.draft.id,
      'accept',
    )
    expect(other.ok ? 200 : other.status).toBe(404)
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, SUGGESTION_ACCEPTED)),
      )
    expect(line?.actorUserId).toBe(PEOPLE.compliance)
    expect(line?.visibleToClient).toBe('no')
    // Foundations 11.1, rule 3: an accepted proposal is recorded with its own source.
    expect(line?.source).toBe('ai_proposal_accepted')
    expect((line?.after as { proposalId?: string } | undefined)?.proposalId).toBe(out.draft.id)
    // The history names the draft's subject, never its words (D3 v149, 9).
    expect(line?.after).toEqual({
      tool: 'draft_request',
      proposalId: out.draft.id,
      subject: draft().subject,
    })
  })

  it('is dismissed, and that is logged too', async () => {
    const ctx = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
    const out = (await proposeDraft(ctx, draft())) as { draft: { id: string } }
    const rights = await kit.rights(PEOPLE.compliance, 'backoffice')
    expect(value(await decideDraft(kit.db, rights, out.draft.id, 'dismiss')).status).toBe(
      'rejected',
    )
    const lines = await kit.db
      .select({
        action: t.timelineEvent.action,
        after: t.timelineEvent.after,
        source: t.timelineEvent.source,
        visibleToClient: t.timelineEvent.visibleToClient,
      })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, fileId),
          eq(t.timelineEvent.action, SUGGESTION_DISMISSED),
        ),
      )
    const mine = lines.find((l) => (l.after as { proposalId?: string }).proposalId === out.draft.id)
    expect(mine?.source).toBe('in_app')
    expect(mine?.visibleToClient).toBe('no')
    // The subject alone, never the draft's words (D3 v149, 9).
    expect(mine?.after).toEqual({
      tool: 'draft_request',
      proposalId: out.draft.id,
      subject: draft().subject,
    })
  })

  it('names a free subject by its kind only, never the words the copilot wrote', async () => {
    const ctx = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
    const subject = { kind: 'free' as const, text: 'Situation professionnelle' }
    const out = (await proposeDraft(ctx, { ...draft(), subject })) as { draft: { id: string } }
    const rights = await kit.rights(PEOPLE.compliance, 'backoffice')
    expect(value(await decideDraft(kit.db, rights, out.draft.id, 'dismiss')).status).toBe(
      'rejected',
    )
    const [mine] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, fileId),
          eq(t.timelineEvent.action, SUGGESTION_DISMISSED),
          sql`${t.timelineEvent.after}->>'proposalId' = ${out.draft.id}`,
        ),
      )
    // Every staff reader of the file reads this line; the draft itself is its author's only.
    expect(mine?.after).toEqual({
      tool: 'draft_request',
      proposalId: out.draft.id,
      subject: { kind: 'free' },
    })
    expect(JSON.stringify(mine?.after).includes(subject.text)).toBe(false)
  })

  it('is not dismissed by its author once the file is no longer theirs to read', async () => {
    const ctx = await ctxOf(PEOPLE.compliance, 'backoffice', { file: fileId })
    const out = (await proposeDraft(ctx, draft())) as { draft: { id: string } }
    const rights = await kit.rights(PEOPLE.compliance, 'backoffice')
    // The same person, moved to sales: the file's « Historique » is no longer theirs.
    const moved = { ...rights, staffRoles: ['sales' as const] }
    expect(refusal(await readDraft(kit.db, moved, out.draft.id))).toEqual({
      ok: false,
      status: 404,
    })
    const refused = await decideDraft(kit.db, moved, out.draft.id, 'dismiss')
    expect(refused.ok).toBe(false)
    expect(refused.ok ? 0 : refused.status).toBe(404)
    const [row] = await kit.db
      .select({ status: t.aiProposal.status })
      .from(t.aiProposal)
      .where(eq(t.aiProposal.id, out.draft.id))
    expect(row?.status).toBe('proposed')
  })
})

describe('a turn of the copilot', () => {
  const usage = {
    inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 5, text: 5, reasoning: undefined },
  }
  it('ties the draft to the conversation opened from the file', async () => {
    const rights = await kit.rights(PEOPLE.compliance, 'backoffice')
    const c = value(await openConversation(kit.db, rights, { context: { file: fileId } }))
    let step = 0
    const model = new MockLanguageModelV4({
      doStream: async () => {
        step += 1
        const chunks =
          step === 1
            ? [
                {
                  type: 'tool-call',
                  toolCallId: 'd1',
                  toolName: 'draft_request',
                  input: JSON.stringify(draft()),
                },
                { type: 'finish', finishReason: { unified: 'tool-calls', raw: undefined }, usage },
              ]
            : [
                { type: 'text-start', id: 't' },
                { type: 'text-delta', id: 't', delta: 'Le brouillon s’ouvre dans une demande.' },
                { type: 'text-end', id: 't' },
                { type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage },
              ]
        return { stream: simulateReadableStream({ chunks: chunks as never[] }) }
      },
    })
    const stream = value(
      await takeTurn(
        kit.db,
        rights,
        { conversationId: c.id, text: 'Rédige une demande.', channel: 'chat', locale: 'fr' },
        { model, lexicon },
      ),
    )
    const reader = stream.getReader()
    for (;;) if ((await reader.read()).done) break
    const rows = await kit.db
      .select()
      .from(t.aiProposal)
      .where(eq(t.aiProposal.conversationId, c.id))
    expect(rows.length).toBe(1)
    expect((rows[0]?.content as { targetId: string } | undefined)?.targetId).toBe(fileId)
  })
})
